/**
 * Adds the EDU-CATALOG-001 parent courses as drafts. Preview by default.
 *
 *   SEED_DATABASE_URL=... node scripts/seed-catalog.js                      preview, writes nothing
 *   SEED_DATABASE_URL=... node scripts/seed-catalog.js --apply              local database
 *   SEED_DATABASE_URL=... node scripts/seed-catalog.js --apply --host=HOST  any other database, naming it
 *
 * The connection is read only from SEED_DATABASE_URL, never from .env. Only missing rows are created;
 * existing rows are never changed, nothing is published and no people or enrolments are created.
 */
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const SEED_FILE = resolve(__dirname, '../../../docs/EDU-CATALOG-001-COURSE-SEED.json');

function validate(seed) {
  const problems = [];
  const unique = (label, values) => values.forEach((v, i) => values.indexOf(v) !== i && problems.push(`Duplicate ${label}: ${v}`));
  const { courses, subjects, educationLevels } = seed;
  for (const key of ['courseCode', 'slug', 'title']) unique(key, courses.map((c) => c[key]));
  unique('subject code', subjects.map((s) => s.code));
  unique('level code', educationLevels.map((l) => l.code));
  for (const c of courses) {
    const at = `${c.courseCode}:`;
    if (!subjects.some((s) => s.code === c.subjectCode)) problems.push(`${at} unknown subject`);
    if (!educationLevels.some((l) => l.code === c.educationLevelCode)) problems.push(`${at} unknown level`);
    if (c.status !== 'DRAFT') problems.push(`${at} must be DRAFT`);
    if (!c.title || c.title.length > 200 || !c.description || c.description.length < 20) problems.push(`${at} title or description`);
    if (!['BEGINNER', 'INTERMEDIATE', 'ADVANCED'].includes(c.difficultyLevel)) problems.push(`${at} difficulty`);
    if (!(c.estimatedDurationHours > 0 && c.estimatedDurationHours <= 9999) || !(c.gradeMin <= c.gradeMax)) problems.push(`${at} duration or grades`);
    for (const p of c.recommendedPrerequisiteCodes) if (p === c.courseCode || !courses.some((x) => x.courseCode === p)) problems.push(`${at} bad prerequisite ${p}`);
  }
  return problems;
}

/** Creates what is missing inside one transaction. With apply=false it only reports what it would do. */
async function seedCatalog(prisma, seed, apply = false) {
  const problems = validate(seed);
  if (problems.length) throw new Error(`Seed file is invalid: ${problems.join('; ')}`);

  return prisma.$transaction(async (tx) => {
    const report = { subjects: [], levels: [], courses: [], prerequisites: 0, skipped: [] };
    const pathway = await tx.educationPathway.findUnique({ where: { pathwayCode: seed.pathwayCode } });
    if (!pathway) throw new Error(`Pathway ${seed.pathwayCode} does not exist.`);

    const subjectIds = new Map();
    for (const s of seed.subjects) {
      const found = await tx.subject.findFirst({ where: { OR: [{ code: s.code }, { name: { equals: s.name, mode: 'insensitive' } }] } });
      if (!found) report.subjects.push(s.code);
      const row = found ?? (apply ? await tx.subject.create({ data: { code: s.code, name: s.name, subjectCategory: s.subjectCategory } }) : null);
      subjectIds.set(s.code, row?.id);
    }
    const levelIds = new Map();
    for (const l of seed.educationLevels) {
      const found = await tx.educationLevel.findFirst({ where: { pathwayId: pathway.id, OR: [{ code: l.code }, { name: l.name }] } });
      if (!found) report.levels.push(l.code);
      const row = found ?? (apply ? await tx.educationLevel.create({ data: { pathwayId: pathway.id, code: l.code, name: l.name, sequenceOrder: l.sequence } }) : null);
      levelIds.set(l.code, row?.id);
    }

    const courseIds = new Map();
    const created = new Set();
    for (const c of seed.courses) {
      const found = await tx.course.findFirst({
        where: { OR: [{ courseCode: c.courseCode }, { slug: c.slug }, { title: { equals: c.title, mode: 'insensitive' } }] },
        select: { id: true, courseCode: true },
      });
      if (found) {
        report.skipped.push(c.courseCode);
        // Only our own earlier row may be linked to; a course that merely shares a title is left alone.
        if (found.courseCode === c.courseCode) courseIds.set(c.courseCode, found.id);
        continue;
      }
      report.courses.push(c.courseCode);
      if (!apply) continue;
      const row = await tx.course.create({
        data: {
          courseCode: c.courseCode, slug: c.slug, title: c.title, description: c.description,
          subjectId: subjectIds.get(c.subjectCode), educationLevelId: levelIds.get(c.educationLevelCode),
          difficultyLevel: c.difficultyLevel, estimatedDurationHours: c.estimatedDurationHours, languageCode: c.languageCode, status: 'DRAFT',
        },
        select: { id: true },
      });
      courseIds.set(c.courseCode, row.id);
      created.add(c.courseCode);
    }

    // RECOMMENDED, not REQUIRED: these are advice and must not block anyone's enrolment.
    for (const c of seed.courses) {
      for (const p of c.recommendedPrerequisiteCodes) {
        if (!apply) { if (report.courses.includes(c.courseCode)) report.prerequisites++; continue; }
        if (!created.has(c.courseCode) || !courseIds.has(p)) continue;
        await tx.coursePrerequisite.create({ data: { courseId: courseIds.get(c.courseCode), prerequisiteCourseId: courseIds.get(p), requirementType: 'RECOMMENDED' } });
        report.prerequisites++;
      }
    }
    return report;
  }, { timeout: 60000 });
}

/** The same seed as one statement for a database console: creates only what is missing, all or nothing. */
function seedSql(seed) {
  const problems = validate(seed);
  if (problems.length) throw new Error(`Seed file is invalid: ${problems.join('; ')}`);
  const json = JSON.stringify(seed);
  if (json.includes('$seed$') || json.includes('$json$')) throw new Error('Seed text cannot be quoted safely.');
  return `DO $seed$
DECLARE
  d jsonb := $json$${json}$json$::jsonb;
  pathway uuid; s jsonb; l jsonb; c jsonb; p text; made uuid; needed uuid; created text[] := '{}';
BEGIN
  SELECT id INTO pathway FROM education_pathways WHERE pathway_code = d->>'pathwayCode';
  IF pathway IS NULL THEN RAISE EXCEPTION 'The school pathway does not exist. Nothing was changed.'; END IF;

  FOR s IN SELECT * FROM jsonb_array_elements(d->'subjects') LOOP
    INSERT INTO subjects (code, name, subject_category)
    SELECT s->>'code', s->>'name', s->>'subjectCategory'
    WHERE NOT EXISTS (SELECT 1 FROM subjects WHERE code = s->>'code' OR lower(name) = lower(s->>'name'));
  END LOOP;

  FOR l IN SELECT * FROM jsonb_array_elements(d->'educationLevels') LOOP
    INSERT INTO education_levels (pathway_id, code, name, sequence_order)
    SELECT pathway, l->>'code', l->>'name', (l->>'sequence')::int
    WHERE NOT EXISTS (SELECT 1 FROM education_levels WHERE pathway_id = pathway AND (code = l->>'code' OR name = l->>'name'));
  END LOOP;

  FOR c IN SELECT * FROM jsonb_array_elements(d->'courses') LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM courses WHERE course_code = c->>'courseCode' OR slug = c->>'slug' OR lower(title) = lower(c->>'title'));
    INSERT INTO courses (course_code, slug, title, description, subject_id, education_level_id, difficulty_level, estimated_duration_hours, language_code, status)
    VALUES (
      c->>'courseCode', c->>'slug', c->>'title', c->>'description',
      (SELECT x.id FROM subjects x, jsonb_array_elements(d->'subjects') y
        WHERE y->>'code' = c->>'subjectCode' AND (x.code = y->>'code' OR lower(x.name) = lower(y->>'name')) LIMIT 1),
      (SELECT x.id FROM education_levels x, jsonb_array_elements(d->'educationLevels') y
        WHERE x.pathway_id = pathway AND y->>'code' = c->>'educationLevelCode' AND (x.code = y->>'code' OR x.name = y->>'name') LIMIT 1),
      c->>'difficultyLevel', (c->>'estimatedDurationHours')::numeric, c->>'languageCode', 'DRAFT');
    created := created || (c->>'courseCode');
  END LOOP;

  FOR c IN SELECT * FROM jsonb_array_elements(d->'courses') LOOP
    CONTINUE WHEN NOT (c->>'courseCode') = ANY (created);
    SELECT id INTO made FROM courses WHERE course_code = c->>'courseCode';
    FOR p IN SELECT * FROM jsonb_array_elements_text(c->'recommendedPrerequisiteCodes') LOOP
      SELECT id INTO needed FROM courses WHERE course_code = p;
      CONTINUE WHEN needed IS NULL;
      INSERT INTO course_prerequisites (course_id, prerequisite_course_id, requirement_type) VALUES (made, needed, 'RECOMMENDED');
    END LOOP;
  END LOOP;
END $seed$;`;
}

async function main() {
  if (process.argv.includes('--sql')) {
    const out = resolve(__dirname, '../../../docs/EDU-CATALOG-001-SEED.sql');
    const check = `SELECT status, count(*) AS courses FROM courses WHERE course_code LIKE 'OGE-%' GROUP BY status;`;
    require('node:fs').writeFileSync(out, `${seedSql(JSON.parse(readFileSync(SEED_FILE, 'utf8')))}\n\n${check}\n`);
    console.log(`Wrote ${out}`);
    return;
  }
  const url = process.env.SEED_DATABASE_URL;
  if (!url) throw new Error('Set SEED_DATABASE_URL to the database to use.');
  const host = new URL(url).hostname;
  const apply = process.argv.includes('--apply');
  if (apply && !['localhost', '127.0.0.1'].includes(host) && !process.argv.includes(`--host=${host}`)) {
    throw new Error(`To write to ${host}, add --host=${host}`);
  }
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    const report = await seedCatalog(prisma, JSON.parse(readFileSync(SEED_FILE, 'utf8')), apply);
    console.log(`${apply ? 'Created' : 'Would create'} on ${host}: ${report.subjects.length} subjects, ${report.levels.length} levels, ${report.courses.length} draft courses, ${report.prerequisites} recommended prerequisites. Already present: ${report.skipped.length}.`);
  } finally {
    await prisma.$disconnect();
  }
}

module.exports = { seedCatalog, seedSql, validate, SEED_FILE };
if (require.main === module) main().catch((e) => { console.error(e.code ? `Failed: ${e.name} ${e.code}` : e.message); process.exitCode = 1; });
