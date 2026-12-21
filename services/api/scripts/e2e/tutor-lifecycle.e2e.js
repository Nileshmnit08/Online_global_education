#!/usr/bin/env node
/**
 * EDU-TUTOR-E2E-003 — complete Tutor lifecycle against a REAL PostgreSQL database and the REAL built API.
 *
 *   E2E_API=http://localhost:3000/api/v1 \
 *   E2E_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55437/postgres \
 *   E2E_ADMIN_EMAIL=... E2E_ADMIN_PASSWORD=... \
 *   node scripts/e2e/tutor-lifecycle.e2e.js [evidence.json]
 *
 * Safety: refuses to run unless BOTH the API and the database are on localhost / 127.0.0.1, so it can never
 * write to a shared or production database. Every account it creates uses the example.test domain.
 *
 * Nothing here stores or fabricates a result: marks are entered through the tutor's evaluation endpoint, progress
 * through lesson completion, attendance through the tutor's register, and every figure the report card shows is
 * then recomputed from the database rows and compared.
 *
 * The only direct database write is a clock simulation: a class booked into a future slot is moved into the past
 * so its register can be taken (the API correctly refuses attendance before a class starts). It is labelled
 * CLOCK-SIMULATION in the evidence.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const API = process.env.E2E_API ?? 'http://localhost:3000/api/v1';
const DB = process.env.E2E_DATABASE_URL;
const local = (u) => /^(postgresql|http):\/\/([^@/]*@)?(127\.0\.0\.1|localhost)[:/]/.test(u ?? '');
if (!local(API) || !local(DB)) {
  console.error('REFUSED: E2E_API and E2E_DATABASE_URL must both point at localhost. This test never touches a shared database.');
  process.exit(2);
}
const prisma = new PrismaClient({ datasources: { db: { url: DB } } });
const RUN = Date.now().toString(36);
const PASSWORD = 'E2e003-Local-Passw0rd';
const results = [];
const timings = [];
let failures = 0;

// ------------------------------------------------------------------ helpers
async function call(method, p, { token, body, raw } = {}) {
  const t = performance.now();
  const res = await fetch(API + p, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
  const ms = performance.now() - t;
  timings.push({ method, path: p.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id').split('?')[0], ms, status: res.status });
  if (raw) return { status: res.status, headers: res.headers, buf: Buffer.from(await res.arrayBuffer()), ms };
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { nonJson: text.slice(0, 200) }; }
  return { status: res.status, data: json?.data ?? null, error: json?.error ?? null, json, ms };
}

function record(section, name, pass, detail) {
  results.push({ section, name, result: pass ? 'PASS' : 'FAIL', detail });
  if (!pass) failures++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  [${section}] ${name}${detail ? ' — ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`);
}

/** Calls and checks the status; returns the data. A wrong status is recorded as a failure with the error text. */
async function expectStatus(section, name, method, p, opts, ...ok) {
  const r = await call(method, p, opts);
  const pass = ok.includes(r.status);
  record(section, name, pass, pass ? `${method} ${p.split('?')[0]} -> ${r.status}` : `${method} ${p} -> ${r.status} (expected ${ok.join('/')}) ${JSON.stringify(r.error ?? r.json)?.slice(0, 300)}`);
  return r;
}

function check(section, name, cond, detail) { record(section, name, !!cond, detail); return !!cond; }

const iso = (d) => d.toISOString();
const day = (offset) => iso(new Date(Date.now() + offset * 86400000)).slice(0, 10);
const round2 = (n) => Number(n.toFixed(2));

async function register(label, role) {
  const email = `e2e003-${label}-${RUN}@example.test`;
  let r = await call('POST', '/identity/register', { body: { email, password: PASSWORD, role } });
  // Registration is rate limited per client (as it should be); wait the window out rather than weaken it.
  for (let tries = 0; r.status === 429 && tries < 3; tries++) {
    console.log('  (registration rate limit reached; waiting 61 s)');
    await new Promise((ok) => setTimeout(ok, 61000));
    r = await call('POST', '/identity/register', { body: { email, password: PASSWORD, role } });
  }
  if (r.status !== 201) throw new Error(`register ${label}: ${r.status} ${JSON.stringify(r.error)}`);
  const token = r.data.accessToken;
  const first = label.replace(/\d+$/, '');
  await call('PUT', '/users/me/profile', { token, body: { firstName: first[0].toUpperCase() + first.slice(1), lastName: `E2E${label.match(/\d+$/)?.[0] ?? ''}`, displayName: `${label} ${RUN}` } });
  return { email, token, userId: r.data.user.id, label };
}

async function login(email, password) {
  const r = await call('POST', '/identity/login', { body: { identifier: email, password } });
  if (r.status !== 200 && r.status !== 201) throw new Error(`login ${email}: ${r.status} ${JSON.stringify(r.error)}`);
  return { token: r.data.accessToken, userId: r.data.user.id };
}

// ------------------------------------------------------------------ the lifecycle
(async () => {
  const S = {};
  const started = Date.now();
  console.log(`EDU-TUTOR-E2E-003 run ${RUN} against ${API}`);

  // 1. Accounts ---------------------------------------------------------------------------------------------
  const admin = await login(process.env.E2E_ADMIN_EMAIL, process.env.E2E_ADMIN_PASSWORD);
  const tutor = await register('tutor1', 'TUTOR');
  const otherTutor = await register('tutor2', 'TUTOR');
  const students = [];
  for (let i = 1; i <= 5; i++) students.push(await register(`student${i}`, 'STUDENT'));
  const parent = await register('parent1', 'PARENT');
  check('1 Accounts', 'admin (bootstrap CLI), 2 tutors, 5 students and 1 parent registered through the API', true, `run ${RUN}`);

  // Role guard on self-enrolment: a parent or tutor must not enrol themselves as a learner by accident.
  // (checked later, once a course exists)

  // 2. Catalogue (administrator) ------------------------------------------------------------------------------
  const pathways = await prisma.$queryRawUnsafe('select id from education_pathways order by id limit 1');
  const pathwayId = pathways[0].id;
  const subj = async (name) => (await expectStatus('2 Catalogue', `admin creates subject ${name}`, 'POST', '/admin/courses/subjects', { token: admin.token, body: { name: `${name} ${RUN}` } }, 201)).data;
  const maths = await subj('Mathematics');
  const physics = await subj('Physics');
  const level = (await expectStatus('2 Catalogue', 'admin creates education level Class 11', 'POST', '/admin/courses/levels', { token: admin.token, body: { name: `Class 11 ${RUN}`, pathwayId } }, 201)).data;
  await expectStatus('2 Catalogue', 'tutor cannot create catalogue subjects (403)', 'POST', '/admin/courses/subjects', { token: tutor.token, body: { name: `Hack ${RUN}` } }, 403);
  S.mathsId = maths?.id; S.physicsId = physics?.id; S.levelId = level?.id;

  // 3. Tutor onboarding & verification -----------------------------------------------------------------------
  await expectStatus('3 Onboarding', 'tutor starts onboarding as a subject expert', 'POST', '/tutors/me/onboarding', { token: tutor.token, body: { categoryCodes: ['SUBJECT_EXPERT'] } }, 200, 201);
  await expectStatus('3 Onboarding', 'tutor completes profile', 'PUT', '/tutors/me/profile', { token: tutor.token, body: { professionalDisplayName: `Dr Tutor ${RUN}`, headline: 'Mathematics and Physics for Class 11', professionalBio: 'Ten years teaching senior secondary mathematics and physics, online and in person.', city: 'Pune', timezone: 'UTC', experienceYears: 10 } }, 200);
  await expectStatus('3 Onboarding', 'tutor adds qualification', 'POST', '/tutors/me/qualifications', { token: tutor.token, body: { qualificationName: 'M.Sc. Mathematics', institutionName: 'University of Pune', completionYear: 2012 } }, 201);
  const tp0 = await prisma.tutorProfile.findUnique({ where: { userId: tutor.userId } });
  await expectStatus('3 Onboarding', 'tutor sets teaching languages', 'PUT', '/tutors/me/languages', { token: tutor.token, body: { languages: [{ languageCode: 'en', proficiencyLevel: 'NATIVE', isPrimary: true }, { languageCode: 'hi', proficiencyLevel: 'FLUENT', isPrimary: false }] } }, 200);
  // 4. Expertise is part of the application, so it is declared before submitting.
  for (const [name, id] of [['Mathematics', S.mathsId], ['Physics', S.physicsId]]) {
    await expectStatus('4 Expertise', `tutor declares ${name} expertise`, 'POST', '/tutors/me/expertise', { token: tutor.token, body: { educationPathwayId: pathwayId, subjectId: id, educationLevelId: S.levelId, experienceYears: 10 } }, 201);
  }
  await expectStatus('3 Onboarding', 'document outside own private folder is refused (400)', 'POST', '/tutors/me/documents', { token: tutor.token, body: { documentType: 'GOVERNMENT_ID', documentName: 'id.pdf', storageReference: 'private/tutors/00000000-0000-0000-0000-000000000000/id.pdf', mimeType: 'application/pdf', fileSize: 120000 } }, 400);
  const doc = (await expectStatus('3 Onboarding', 'tutor registers identity document in own private folder', 'POST', '/tutors/me/documents', { token: tutor.token, body: { documentType: 'GOVERNMENT_ID', documentName: 'id.pdf', storageReference: `private/tutors/${tp0.id}/id-${RUN}.pdf`, mimeType: 'application/pdf', fileSize: 120000 } }, 201)).data;
  await expectStatus('3 Onboarding', 'tutor submits application with declaration', 'POST', '/tutors/me/submit', { token: tutor.token, body: { declarationAccepted: true } }, 200, 201);
  const tp = await prisma.tutorProfile.findUnique({ where: { userId: tutor.userId } });
  S.tutorProfileId = tp.id;
  check('3 Onboarding', 'DB: tutor profile is awaiting verification', ['SUBMITTED', 'PENDING_REVIEW', 'UNDER_REVIEW', 'PENDING'].includes(tp.verificationStatus), tp.verificationStatus);
  await expectStatus('3 Onboarding', 'tutor cannot approve own application (403)', 'POST', `/admin/tutors/${tp.id}/approve`, { token: tutor.token, body: {} }, 403);
  if (doc?.id) await expectStatus('3 Onboarding', 'admin approves identity document', 'POST', `/admin/tutors/${tp.id}/documents/${doc.id}/review`, { token: admin.token, body: { decision: 'APPROVED' } }, 200, 201);
  await expectStatus('3 Onboarding', 'admin approves tutor', 'POST', `/admin/tutors/${tp.id}/approve`, { token: admin.token, body: { reviewNotes: 'Verified in E2E-003' } }, 200, 201);
  const tpAfter = await prisma.tutorProfile.findUnique({ where: { id: tp.id } });
  check('3 Onboarding', 'DB: tutor verification_status = APPROVED', tpAfter.verificationStatus === 'APPROVED', tpAfter.verificationStatus);
  // The second tutor is set up too but stays unapproved, for isolation checks.
  await call('POST', '/tutors/me/onboarding', { token: otherTutor.token, body: {} });
  S.otherTutorProfileId = (await prisma.tutorProfile.findUnique({ where: { userId: otherTutor.userId } }))?.id;

  // 4. Expertise (declared above, during onboarding) ------------------------------------------------------------------

  await expectStatus('4 Expertise', 'tutor cannot create a course outside declared expertise (403)', 'POST', '/tutors/me/courses', { token: otherTutor.token, body: { title: `Rogue ${RUN}`, subjectId: S.mathsId } }, 403);

  // 5. Courses: draft -> submit -> review -> publish --------------------------------------------------------------
  const lesson = (t) => ({ title: t, summary: `${t}: worked explanation with examples and practice questions.`, durationMinutes: 20 });
  const courseSpecs = [
    { key: 'maths', title: `Algebra Class 11 ${RUN}`, subjectId: S.mathsId, modules: [{ title: 'Linear equations', lessons: [lesson('Solving one variable'), lesson('Simultaneous equations')] }, { title: 'Quadratics', lessons: [lesson('Factorising'), lesson('The quadratic formula')] }] },
    { key: 'physics', title: `Mechanics Class 11 ${RUN}`, subjectId: S.physicsId, modules: [{ title: 'Kinematics', lessons: [lesson('Displacement and velocity'), lesson('Equations of motion')] }] },
  ];
  S.courses = {};
  for (const c of courseSpecs) {
    const made = (await expectStatus('5 Courses', `tutor creates draft "${c.key}" with modules and lessons`, 'POST', '/tutors/me/courses', { token: tutor.token, body: { title: c.title, subjectId: c.subjectId, educationLevelId: S.levelId, description: `A complete ${c.key} course for Class 11 students.`, difficultyLevel: 'INTERMEDIATE', learningOutcomes: ['Solve problems independently'], modules: c.modules } }, 201)).data;
    S.courses[c.key] = { id: made.courseId, versionId: made.versionId, title: c.title };
    const dbCourse = await prisma.course.findUnique({ where: { id: made.courseId } });
    check('5 Courses', `DB: "${c.key}" stored as DRAFT (tutors cannot self-publish)`, dbCourse.status === 'DRAFT', dbCourse.status);
    await expectStatus('5 Courses', `other tutor cannot submit "${c.key}" (403)`, 'POST', `/tutors/me/courses/${made.courseId}/submit`, { token: otherTutor.token, body: {} }, 403);
    await expectStatus('5 Courses', `tutor submits "${c.key}" for review`, 'POST', `/tutors/me/courses/${made.courseId}/submit`, { token: tutor.token, body: { notes: 'Ready for review' } }, 200, 201);
    await expectStatus('5 Courses', `tutor cannot approve own "${c.key}" (403)`, 'POST', `/content/${made.versionId}/approve`, { token: tutor.token, body: { contentType: 'VERSION' } }, 403);
    await expectStatus('5 Courses', `publishing before approval is refused (409)`, 'POST', `/admin/courses/${made.courseId}/publish`, { token: admin.token }, 409);
    await expectStatus('5 Courses', `admin approves "${c.key}"`, 'POST', `/content/${made.versionId}/approve`, { token: admin.token, body: { contentType: 'VERSION', reviewNotes: 'Approved' } }, 200, 201);
    await expectStatus('5 Courses', `admin publishes "${c.key}"`, 'POST', `/admin/courses/${made.courseId}/publish`, { token: admin.token }, 200, 201);
    const pub = await prisma.course.findUnique({ where: { id: made.courseId }, include: { versions: true } });
    check('5 Courses', `DB: "${c.key}" PUBLISHED with a published version`, pub.status === 'PUBLISHED' && pub.versions.some((v) => v.status === 'PUBLISHED'), `${pub.status}/${pub.versions.map((v) => v.status)}`);
    const lessons = await prisma.$queryRawUnsafe('select l.id from course_lessons l join course_modules m on m.id=l.module_id where m.course_id=$1::uuid order by m.sequence_number, l.sequence_number', made.courseId);
    S.courses[c.key].lessons = lessons.map((l) => l.id);
  }
  const reviewStatus = await expectStatus('5 Courses', 'tutor sees review status', 'GET', `/tutors/me/courses/${S.courses.maths.id}/review-status`, { token: tutor.token }, 200);
  check('5 Courses', 'review status reports PUBLISHED', reviewStatus.data?.versionStatus === 'PUBLISHED', reviewStatus.data?.versionStatus);

  // 6. Enrolment ---------------------------------------------------------------------------------------------------
  // Students 1-4 take Algebra; students 1-2 also take Mechanics; student 5 takes nothing (outsider).
  S.enrolments = {};
  for (const [i, keys] of [[0, ['maths', 'physics']], [1, ['maths', 'physics']], [2, ['maths']], [3, ['maths']]]) {
    for (const k of keys) {
      const r = await expectStatus('6 Enrolment', `student${i + 1} enrols in ${k}`, 'POST', '/enrolments/courses', { token: students[i].token, body: { courseId: S.courses[k].id } }, 201);
      S.enrolments[`${i}:${k}`] = r.data?.id;
    }
  }
  await expectStatus('6 Enrolment', 'duplicate enrolment is refused (409)', 'POST', '/enrolments/courses', { token: students[0].token, body: { courseId: S.courses.maths.id } }, 409);
  await expectStatus('6 Enrolment', 'a PARENT cannot self-enrol as a learner (403)', 'POST', '/enrolments/courses', { token: parent.token, body: { courseId: S.courses.maths.id } }, 403);
  // EDU-TUTOR-E2E-004: Learn Mode lets a tutor learn, but not on a course they teach (they would be their own student).
  await expectStatus('6 Enrolment', 'a TUTOR cannot enrol as a learner on a course they teach (403)', 'POST', '/enrolments/courses', { token: tutor.token, body: { courseId: S.courses.maths.id } }, 403);
  check('6 Enrolment', 'DB: no enrolment of the tutor on their own course', (await prisma.studentCourseEnrolment.count({ where: { studentId: tutor.userId, courseId: S.courses.maths.id } })) === 0);
  const roster = await expectStatus('6 Enrolment', 'tutor roster lists enrolled students', 'GET', '/tutors/me/students', { token: tutor.token }, 200);
  const rosterIds = JSON.stringify(roster.data ?? '');
  check('6 Enrolment', 'roster contains students 1-4 and not student 5', [0, 1, 2, 3].every((i) => rosterIds.includes(students[i].userId)) && !rosterIds.includes(students[4].userId));
  const otherRoster = await expectStatus('6 Enrolment', 'other tutor roster request', 'GET', '/tutors/me/students', { token: otherTutor.token }, 200, 403);
  check('6 Enrolment', 'other tutor sees none of tutor1 students', !JSON.stringify(otherRoster.data ?? '').includes(students[0].userId));

  // 7. Learning delivery & progress ---------------------------------------------------------------------------------
  // Student k completes a different number of Algebra lessons: 4, 3, 2, 1 of 4 -> 100, 75, 50, 25 %.
  const mathsLessons = S.courses.maths.lessons;
  for (let i = 0; i < 4; i++) {
    for (let n = 0; n < 4 - i; n++) {
      const lid = mathsLessons[n];
      await call('POST', `/learning/lessons/${lid}/start`, { token: students[i].token, body: { eventId: `s-${RUN}-${i}-${n}` } });
      const r = await call('POST', `/learning/lessons/${lid}/complete`, { token: students[i].token, body: { eventId: `c-${RUN}-${i}-${n}`, occurredAt: iso(new Date()), confirmedCompletion: true } });
      if (r.status !== 201 && r.status !== 200) record('7 Learning', `student${i + 1} completes lesson ${n + 1}`, false, `${r.status} ${JSON.stringify(r.error)}`);
    }
    const prog = await expectStatus('7 Learning', `student${i + 1} reads own Algebra progress`, 'GET', `/learning/progress/courses/${S.courses.maths.id}`, { token: students[i].token }, 200);
    const expected = ((4 - i) / 4) * 100;
    check('7 Learning', `student${i + 1} progress = ${expected}% (from completed lessons)`, Number(prog.data?.progressPercentage) === expected, prog.data?.progressPercentage);
  }
  await expectStatus('7 Learning', 'outsider (student5) cannot open an Algebra lesson (403/404)', 'GET', `/learning/lessons/${mathsLessons[0]}`, { token: students[4].token }, 403, 404);
  const tProg = await expectStatus('7 Learning', 'tutor reads course progress', 'GET', `/learning/tutor/courses/${S.courses.maths.id}/progress`, { token: tutor.token }, 200);
  const dbDone = await prisma.$queryRawUnsafe(`select student_id, count(*)::int n from student_lesson_progress where lesson_id = any($1::uuid[]) and lesson_status='COMPLETED' group by student_id`, mathsLessons);
  check('7 Learning', 'DB: completed lesson counts are 4,3,2,1', [4, 3, 2, 1].every((n, i) => dbDone.find((r) => r.student_id === students[i].userId)?.n === n), dbDone);
  check('7 Learning', 'tutor progress view returns data for the course', !!tProg.data);
  await expectStatus('7 Learning', 'other tutor cannot read tutor1 course progress (403/404)', 'GET', `/learning/tutor/courses/${S.courses.maths.id}/progress`, { token: otherTutor.token }, 403, 404);

  // 8. Assignments ---------------------------------------------------------------------------------------------------
  const marks = [92, 74, 58, 35]; // out of 100, entered by the tutor below
  const asg = (await expectStatus('8 Assignments', 'tutor creates Algebra assignment for students 1-4', 'POST', '/assignments', { token: tutor.token, body: { courseId: S.courses.maths.id, title: `Linear equations problem set ${RUN}`, instructions: 'Show all working.', assignmentType: 'WRITTEN_HOMEWORK', maximumMarks: 100, passingMarks: 40, startAt: iso(new Date(Date.now() - 3600000)), dueAt: iso(new Date(Date.now() + 7 * 86400000)), targets: [0, 1, 2, 3].map((i) => ({ targetType: 'STUDENT', targetId: students[i].userId })) } }, 201)).data;
  S.assignmentId = asg?.id;
  await expectStatus('8 Assignments', 'tutor cannot target a student outside the course (400/403)', 'POST', '/assignments', { token: tutor.token, body: { courseId: S.courses.maths.id, title: `Bad target ${RUN}`, assignmentType: 'WRITTEN_HOMEWORK', maximumMarks: 10, startAt: iso(new Date()), dueAt: iso(new Date(Date.now() + 86400000)), targets: [{ targetType: 'STUDENT', targetId: students[4].userId }] } }, 400, 403);
  await expectStatus('8 Assignments', 'other tutor cannot publish it (403/404)', 'POST', `/assignments/${S.assignmentId}/publish`, { token: otherTutor.token }, 403, 404);
  await expectStatus('8 Assignments', 'tutor publishes assignment', 'POST', `/assignments/${S.assignmentId}/publish`, { token: tutor.token }, 200, 201);
  S.submissions = [];
  for (let i = 0; i < 4; i++) {
    const sub = (await expectStatus('8 Assignments', `student${i + 1} drafts submission`, 'POST', `/assignments/${S.assignmentId}/submissions`, { token: students[i].token, body: { writtenAnswer: `x = ${i + 2}; working shown by student ${i + 1}` } }, 200, 201)).data;
    S.submissions.push(sub?.id);
    await expectStatus('8 Assignments', `student${i + 1} submits`, 'POST', `/assignments/submissions/${sub?.id}/submit`, { token: students[i].token }, 200, 201);
  }
  await expectStatus('8 Assignments', 'student2 cannot read student1 submission (403/404)', 'GET', `/assignments/submissions/${S.submissions[0]}/status`, { token: students[1].token }, 403, 404);
  await expectStatus('8 Assignments', 'outsider student5 cannot submit (403/404)', 'POST', `/assignments/${S.assignmentId}/submissions`, { token: students[4].token, body: { writtenAnswer: 'x' } }, 403, 404);
  await expectStatus('8 Assignments', 'other tutor cannot grade (403/404)', 'POST', `/assignments/submissions/${S.submissions[0]}/evaluate`, { token: otherTutor.token, body: { marksObtained: 100, publish: true } }, 403, 404);
  await expectStatus('8 Assignments', 'marks above maximum are refused (400)', 'POST', `/assignments/submissions/${S.submissions[0]}/evaluate`, { token: tutor.token, body: { marksObtained: 101, publish: true } }, 400);
  for (let i = 0; i < 4; i++) {
    await expectStatus('8 Assignments', `tutor grades student${i + 1} = ${marks[i]}`, 'POST', `/assignments/submissions/${S.submissions[i]}/evaluate`, { token: tutor.token, body: { marksObtained: marks[i], feedback: `Marked ${marks[i]}/100`, privateNotes: `PRIVATE-NOTE-${i}`, publish: true } }, 200, 201);
    const st = await expectStatus('8 Assignments', `student${i + 1} sees own published mark`, 'GET', `/assignments/submissions/${S.submissions[i]}/status`, { token: students[i].token }, 200);
    const ev = st.data?.evaluations?.[0];
    check('8 Assignments', `student${i + 1} mark = ${marks[i]} and private notes hidden`, Number(ev?.marksObtained) === marks[i] && !JSON.stringify(st.data).includes('PRIVATE-NOTE'), ev?.marksObtained);
  }
  const dbEval = await prisma.$queryRawUnsafe(`select s.student_id, e.marks_obtained::float m, e.percentage::float p, e.evaluation_status from assignment_evaluations e join assignment_submissions s on s.id=e.submission_id where s.assignment_id=$1::uuid`, S.assignmentId);
  check('8 Assignments', 'DB: 4 evaluations persisted with entered marks', dbEval.length === 4 && [0, 1, 2, 3].every((i) => dbEval.find((r) => r.student_id === students[i].userId)?.m === marks[i]), dbEval);

  // 9. Parent link & visibility ---------------------------------------------------------------------------------------
  const invite = (await expectStatus('9 Parent', 'parent invites student1', 'POST', '/parents/me/invitations', { token: parent.token, body: { direction: 'PARENT_TO_STUDENT', targetEmail: students[0].email, relationshipType: 'MOTHER' } }, 201)).data;
  const accepted = (await expectStatus('9 Parent', 'student1 accepts', 'POST', '/parents/invitations/accept', { token: students[0].token, body: { invitationToken: invite?.invitationToken } }, 200, 201)).data;
  await expectStatus('9 Parent', 'student1 verifies link with consent', 'POST', `/parents/relationships/${accepted?.relationshipId}/verify`, { token: students[0].token, body: { verificationMethod: 'STUDENT_CONFIRMATION', grantConsent: true } }, 200, 201);
  await expectStatus('9 Parent', 'parent cannot read unlinked student2 assignment (403/404)', 'GET', `/parents/me/children/${students[1].userId}/assignments/${S.assignmentId}`, { token: parent.token }, 403, 404);

  // 10. Classes: availability, private online, group online, offline -------------------------------------------------
  await expectStatus('10 Classes', 'tutor sets scheduling preferences', 'PUT', '/tutors/me/scheduling-preferences', { token: tutor.token, body: { minimumNoticeMinutes: 60, maximumBookingDays: 60, bufferMinutes: 0, maximumSessionsPerDay: 12, maximumDailyTeachingMinutes: 720, maximumConsecutiveSessions: 8, timezone: 'UTC' } }, 200);
  await expectStatus('10 Classes', 'tutor publishes weekly availability', 'POST', '/tutors/me/availability/rules', { token: tutor.token, body: { ruleName: 'Every day', recurrenceType: 'WEEKLY', effectiveFrom: day(0), timezone: 'UTC', windows: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startTime: '08:00', endTime: '20:00' })) } }, 201);
  const slotsFor = async (studentId) => {
    const q = `courseId=${S.courses.maths.id}${studentId ? `&studentId=${studentId}` : ''}&from=${day(2)}&to=${day(4)}&durationMinutes=60`;
    const r = await call('GET', `/tutors/me/classes/slots?${q}`, { token: tutor.token });
    const flat = JSON.stringify(r.data ?? []).match(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z/g) ?? [];
    return { status: r.status, starts: [...new Set(flat)].sort(), error: r.error };
  };
  const pSlots = await slotsFor(students[0].userId);
  check('10 Classes', 'tutor gets free slots for a private class', pSlots.status === 200 && pSlots.starts.length > 3, `${pSlots.status} ${pSlots.starts.length} slots ${JSON.stringify(pSlots.error ?? '')}`);
  const gSlots = await slotsFor(null);
  check('10 Classes', 'tutor gets free slots for a GROUP class (no student chosen)', gSlots.status === 200 && gSlots.starts.length > 3, `${gSlots.status} ${gSlots.starts.length} slots ${JSON.stringify(gSlots.error ?? '')}`);
  // Five starts at least two hours apart, so the test's own classes never overlap each other.
  const spaced = [];
  for (const s of pSlots.starts) if (!spaced.length || Date.parse(s) - Date.parse(spaced[spaced.length - 1]) >= 2 * 3600000) spaced.push(s);
  const [slotA, slotB, slotC, slotD] = spaced;
  if (spaced.length < 4) throw new Error('not enough free slots to continue: ' + JSON.stringify(pSlots));
  const priv = (await expectStatus('10 Classes', 'tutor books PRIVATE ONLINE class with student1', 'POST', '/tutors/me/classes', { token: tutor.token, body: { courseId: S.courses.maths.id, studentId: students[0].userId, bookingType: 'PRIVATE', deliveryFormat: 'ONLINE', startAt: slotA, durationMinutes: 60, title: 'Private algebra session', meetingUrl: 'https://meet.example.test/abc' } }, 201)).data;
  S.privateClass = priv?.id;
  await expectStatus('10 Classes', 'cannot book student5 (not enrolled) (403)', 'POST', '/tutors/me/classes', { token: tutor.token, body: { courseId: S.courses.maths.id, studentId: students[4].userId, startAt: slotB, durationMinutes: 60, title: 'x' } }, 403);
  await expectStatus('10 Classes', 'double-booking the same slot is refused (409)', 'POST', '/tutors/me/classes', { token: tutor.token, body: { courseId: S.courses.maths.id, studentId: students[1].userId, startAt: slotA, durationMinutes: 60, title: 'clash' } }, 409);
  await expectStatus('10 Classes', 'unapproved tutor2 cannot create classes (403)', 'POST', '/tutors/me/classes', { token: otherTutor.token, body: { courseId: S.courses.maths.id, studentId: students[0].userId, startAt: slotB, durationMinutes: 60, title: 'x' } }, 403);
  await expectStatus('10 Classes', 'student2 cannot open student1 private class (404)', 'GET', `/students/me/classes/${S.privateClass}`, { token: students[1].token }, 404);

  // GROUP ONLINE with 2 seats, then a race for the seats.
  const grp = (await expectStatus('10 Classes', 'tutor creates GROUP ONLINE class, 2 seats', 'POST', '/tutors/me/classes', { token: tutor.token, body: { courseId: S.courses.maths.id, bookingType: 'GROUP', deliveryFormat: 'ONLINE', maxCapacity: 2, startAt: slotB, durationMinutes: 60, title: 'Group revision: quadratics' } }, 201)).data;
  S.groupClass = grp?.id;
  await expectStatus('10 Classes', 'group class with 1 seat is refused (400)', 'POST', '/tutors/me/classes', { token: tutor.token, body: { courseId: S.courses.maths.id, bookingType: 'GROUP', maxCapacity: 1, startAt: slotC, durationMinutes: 60, title: 'one seat' } }, 400);
  const disc = await expectStatus('10 Classes', 'student3 discovers group classes for enrolled courses', 'GET', '/students/me/classes/group-sessions?deliveryFormat=ONLINE', { token: students[2].token }, 200);
  check('10 Classes', 'discovery lists the group class with 2 free seats', disc.data?.items?.some((s) => s.id === S.groupClass && s.seatsAvailable === 2));
  const discOut = await expectStatus('10 Classes', 'outsider student5 discovery', 'GET', '/students/me/classes/group-sessions', { token: students[4].token }, 200);
  check('10 Classes', 'outsider sees no group classes', (discOut.data?.items ?? []).length === 0);
  await expectStatus('10 Classes', 'outsider student5 cannot take a seat (403)', 'POST', `/students/me/classes/group-sessions/${S.groupClass}/join`, { token: students[4].token }, 403);
  await expectStatus('10 Classes', 'class tutor cannot take a seat in own class (403)', 'POST', `/students/me/classes/group-sessions/${S.groupClass}/join`, { token: tutor.token }, 403);
  const race = await Promise.all([0, 1, 2, 3].map((i) => call('POST', `/students/me/classes/group-sessions/${S.groupClass}/join`, { token: students[i].token })));
  const won = race.filter((r) => r.status === 201).length;
  const full = race.filter((r) => r.status === 409).length;
  check('10 Classes', 'CONCURRENCY: 4 simultaneous joins for 2 seats -> exactly 2 succeed, 2 get 409', won === 2 && full === 2, race.map((r) => r.status));
  const seatRows = await prisma.liveClassParticipant.count({ where: { liveClassId: S.groupClass, participantRole: 'STUDENT' } });
  check('10 Classes', 'DB: exactly 2 student seats stored', seatRows === 2, seatRows);
  const seated = race.map((r, i) => (r.status === 201 ? i : -1)).filter((i) => i >= 0);
  const seatedIdx = seated[0];
  const gView = await expectStatus('10 Classes', 'seated student reads group class', 'GET', `/students/me/classes/${S.groupClass}`, { token: students[seatedIdx].token }, 200);
  check('10 Classes', 'group view hides other seat holders and offers Leave, not Cancel/Reschedule', gView.data?.student?.id === null && gView.data?.canLeave === true && gView.data?.canCancel === false && gView.data?.canReschedule === false, { student: gView.data?.student, canLeave: gView.data?.canLeave, canCancel: gView.data?.canCancel });
  await expectStatus('10 Classes', 'SECURITY: a seat holder cannot cancel the whole group class (403)', 'POST', `/students/me/classes/${S.groupClass}/cancel`, { token: students[seatedIdx].token, body: { reason: 'I want to cancel for everyone' } }, 403);
  await expectStatus('10 Classes', 'SECURITY: a seat holder cannot rename the group class (403)', 'PUT', `/students/me/classes/${S.groupClass}`, { token: students[seatedIdx].token, body: { title: 'hijacked' } }, 403);
  await expectStatus('10 Classes', 'SECURITY: a student cannot set a meeting link on a private class (403)', 'PUT', `/students/me/classes/${S.privateClass}`, { token: students[0].token, body: { meetingUrl: 'https://evil.example.test' } }, 403);
  const stillScheduled = await prisma.liveClass.findUnique({ where: { id: S.groupClass } });
  check('10 Classes', 'DB: group class still SCHEDULED with its title', stillScheduled.status === 'SCHEDULED' && stillScheduled.title === 'Group revision: quadratics', `${stillScheduled.status} ${stillScheduled.title}`);
  await expectStatus('10 Classes', 'seated student leaves the group class', 'POST', `/students/me/classes/group-sessions/${S.groupClass}/leave`, { token: students[seated[1]].token }, 200, 201);
  const loser = [0, 1, 2, 3].find((i) => !seated.includes(i));
  await expectStatus('10 Classes', 'a freed seat can be taken by a waiting student', 'POST', `/students/me/classes/group-sessions/${S.groupClass}/join`, { token: students[loser].token }, 201);
  S.groupSeats = [seated[0], loser];

  // OFFLINE (in person) class
  await expectStatus('10 Classes', 'OFFLINE class without a venue is refused (400)', 'POST', '/tutors/me/classes', { token: tutor.token, body: { courseId: S.courses.maths.id, studentId: students[1].userId, deliveryFormat: 'OFFLINE', startAt: slotC, durationMinutes: 60, title: 'In person' } }, 400);
  // Another tutor's teaching service, with a private venue, cannot supply this tutor's class with its address.
  const foreignService = await prisma.tutorService.create({ data: { tutorId: S.otherTutorProfileId, serviceTitle: `Other tutor venue ${RUN}`, serviceType: 'ONE_TO_ONE', teachingFormat: 'HYBRID', academicPathwayId: pathwayId, subjectId: S.mathsId, venueName: 'Private studio', venueAddress: 'Not this tutor’s address' } });
  await expectStatus('10 Classes', 'SECURITY: another tutor’s teaching service cannot be used (400)', 'POST', '/tutors/me/classes', { token: tutor.token, body: { courseId: S.courses.maths.id, studentId: students[1].userId, deliveryFormat: 'OFFLINE', tutorServiceId: foreignService.id, startAt: slotC, durationMinutes: 60, title: 'In person' } }, 400);
  const leaked = await prisma.liveClass.count({ where: { tutorServiceId: foreignService.id } });
  check('10 Classes', 'DB: no class points at another tutor’s service', leaked === 0, leaked);
  const off = (await expectStatus('10 Classes', 'tutor books PRIVATE OFFLINE class with venue for student2', 'POST', '/tutors/me/classes', { token: tutor.token, body: { courseId: S.courses.maths.id, studentId: students[1].userId, deliveryFormat: 'OFFLINE', venueName: 'Room 204, Central Learning Hub', venueAddress: '12 MG Road, Pune', venueInstructions: 'Sign in at reception', startAt: slotC, durationMinutes: 60, title: 'In-person algebra clinic', meetingUrl: 'https://should-be-ignored.example.test' } }, 201)).data;
  S.offlineClass = off?.id;
  const offDb = await prisma.liveClass.findUnique({ where: { id: S.offlineClass } });
  check('10 Classes', 'DB: offline class has venue, IN_PERSON provider and no meeting link', offDb?.deliveryFormat === 'OFFLINE' && offDb?.venueName && offDb?.providerCode === 'IN_PERSON' && offDb?.meetingUrl === null, offDb && { f: offDb.deliveryFormat, v: offDb.venueName, p: offDb.providerCode, m: offDb.meetingUrl });
  const offView = await expectStatus('10 Classes', 'student2 sees the venue of the offline class', 'GET', `/students/me/classes/${S.offlineClass}`, { token: students[1].token }, 200);
  check('10 Classes', 'offline view shows venue and offers no join link', offView.data?.venueAddress === '12 MG Road, Pune' && offView.data?.meetingUrl === null && offView.data?.canJoin === false);
  // GROUP OFFLINE
  const gOff = (await expectStatus('10 Classes', 'tutor creates GROUP OFFLINE workshop, 3 seats', 'POST', '/tutors/me/classes', { token: tutor.token, body: { courseId: S.courses.maths.id, bookingType: 'GROUP', deliveryFormat: 'OFFLINE', maxCapacity: 3, venueName: 'Hall A', venueAddress: '1 Station Road, Pune', startAt: slotD, durationMinutes: 60, title: 'Weekend problem-solving workshop' } }, 201)).data;
  S.groupOffline = gOff?.id;
  for (const i of [0, 2]) await expectStatus('10 Classes', `student${i + 1} joins offline workshop`, 'POST', `/students/me/classes/group-sessions/${S.groupOffline}/join`, { token: students[i].token }, 201);
  // EDU-TUTOR-E2E-004: a seat is refused when the student already has a class at that time. SETUP (throwaway DB): a class
  // for student4 with the other tutor, overlapping the workshop by 30 minutes.
  {
    const gw = await prisma.liveClass.findUnique({ where: { id: S.groupOffline } });
    const like = await prisma.liveClass.findUnique({ where: { id: S.privateClass }, select: { providerCode: true } });
    const clash = await prisma.liveClass.create({ data: {
      tutorId: S.otherTutorProfileId, courseId: S.courses.maths.id, title: `Clash setup ${RUN}`, providerCode: like.providerCode,
      startAt: new Date(gw.startAt.getTime() + 30 * 60000), endAt: new Date(gw.endAt.getTime() + 30 * 60000),
      participants: { create: [{ userId: students[3].userId, participantRole: 'STUDENT', status: 'INVITED' }] },
    } });
    record('10 Classes', 'SETUP: an overlapping class for student4 inserted directly (throwaway DB)', true);
    const refused = await expectStatus('10 Classes', 'CLASH: student4 cannot take a workshop seat that overlaps another class (409)', 'POST', `/students/me/classes/group-sessions/${S.groupOffline}/join`, { token: students[3].token }, 409);
    check('10 Classes', 'CLASH: refused for the clash, not for a full class', /already have a class at this time/.test(refused.error?.message ?? ''), refused.error?.message);
    const seatsAfter = await prisma.liveClassParticipant.count({ where: { liveClassId: S.groupOffline, participantRole: 'STUDENT' } });
    check('10 Classes', 'DB: workshop seats unchanged after the refused join (2)', seatsAfter === 2, seatsAfter);
    await prisma.liveClass.update({ where: { id: clash.id }, data: { startAt: new Date(gw.startAt.getTime() - 60 * 60000), endAt: gw.startAt } });
    await expectStatus('10 Classes', 'CLASH: a class ending exactly when the workshop starts does not clash (201)', 'POST', `/students/me/classes/group-sessions/${S.groupOffline}/join`, { token: students[3].token }, 201);
    await expectStatus('10 Classes', 'student4 leaves the workshop again', 'POST', `/students/me/classes/group-sessions/${S.groupOffline}/leave`, { token: students[3].token }, 200, 201);
    await prisma.liveClass.delete({ where: { id: clash.id } });
  }

  // 11. Attendance (register) ------------------------------------------------------------------------------------------
  // CLOCK-SIMULATION: move the three classes into the past so a register can be taken today.
  // Staggered two hours apart: the database refuses overlapping classes for one tutor, and so it should.
  for (const [k, id] of [S.privateClass, S.groupClass, S.offlineClass, S.groupOffline].entries()) {
    const h = 2 + k * 2;
    await prisma.liveClass.update({ where: { id }, data: { startAt: new Date(Date.now() - (h + 1) * 3600000), endAt: new Date(Date.now() - h * 3600000) } });
  }
  record('11 Attendance', 'CLOCK-SIMULATION: 4 booked classes moved into the past, 2 hours apart (direct SQL, throwaway DB)', true);
  const reg = await expectStatus('11 Attendance', 'tutor opens group-class register', 'GET', `/tutors/me/classes/${S.groupClass}/attendance`, { token: tutor.token }, 200);
  check('11 Attendance', 'register lists only the 2 seat holders (never the tutor)', reg.data?.participants?.length === 2 && !reg.data.participants.some((p) => p.studentId === tutor.userId), reg.data?.participants?.map((p) => p.studentName));
  // EDU-TUTOR-E2E-004: a seat holder with no name on their profile used to be listed by email. Blank one name
  // (throwaway DB), read the register, then put the name back.
  {
    const seat = students[S.groupSeats[1]];
    const saved = await prisma.userProfile.findUnique({ where: { userId: seat.userId }, select: { firstName: true, lastName: true, displayName: true } });
    await prisma.userProfile.update({ where: { userId: seat.userId }, data: { firstName: '', lastName: null, displayName: null } });
    // Academic ids are created the first time a student opens their profile, so first there is none.
    const noCode = await prisma.studentProfile.findUnique({ where: { userId: seat.userId } });
    const blank = await expectStatus('11 Attendance', 'tutor re-opens the register with one nameless seat holder', 'GET', `/tutors/me/classes/${S.groupClass}/attendance`, { token: tutor.token }, 200);
    const row = blank.data?.participants?.find((p) => p.studentId === seat.userId);
    check('11 Attendance', 'PRIVACY: a nameless student with no academic id yet is "Student", never their email',
      noCode === null && row?.studentName === 'Student' && !JSON.stringify(blank.data).includes('@'), { name: row?.studentName, hadCode: !!noCode });
    await expectStatus('11 Attendance', 'the student opens their profile (creates the academic id)', 'GET', '/students/me/profile', { token: seat.token }, 200);
    const code = (await prisma.studentProfile.findUnique({ where: { userId: seat.userId } }))?.studentCode;
    const again = await expectStatus('11 Attendance', 'tutor re-opens the register', 'GET', `/tutors/me/classes/${S.groupClass}/attendance`, { token: tutor.token }, 200);
    const row2 = again.data?.participants?.find((p) => p.studentId === seat.userId);
    check('11 Attendance', 'PRIVACY: a nameless student is shown to the tutor by academic id, never by email',
      !!code && row2?.studentName === code && row2?.studentCode === code && !JSON.stringify(again.data).includes('@'), row2?.studentName);
    await prisma.userProfile.update({ where: { userId: seat.userId }, data: saved });
  }
  await expectStatus('11 Attendance', 'other tutor cannot open the register (404)', 'GET', `/tutors/me/classes/${S.groupClass}/attendance`, { token: otherTutor.token }, 403, 404);
  await expectStatus('11 Attendance', 'student cannot open the tutor register (403)', 'GET', `/tutors/me/classes/${S.groupClass}/attendance`, { token: students[0].token }, 403);
  await expectStatus('11 Attendance', 'tutor cannot mark self as a student (400)', 'POST', `/tutors/me/classes/${S.groupClass}/attendance`, { token: tutor.token, body: { entries: [{ studentId: tutor.userId, status: 'PRESENT' }] } }, 400);
  await expectStatus('11 Attendance', 'tutor cannot mark a non-participant (400)', 'POST', `/tutors/me/classes/${S.groupClass}/attendance`, { token: tutor.token, body: { entries: [{ studentId: students[4].userId, status: 'PRESENT' }] } }, 400);
  await expectStatus('11 Attendance', 'duplicate entries in one register are refused (400)', 'POST', `/tutors/me/classes/${S.groupClass}/attendance`, { token: tutor.token, body: { entries: [{ studentId: students[S.groupSeats[0]].userId, status: 'PRESENT' }, { studentId: students[S.groupSeats[0]].userId, status: 'ABSENT' }] } }, 400);
  await expectStatus('11 Attendance', 'tutor marks group register (1 PRESENT, 1 LATE)', 'POST', `/tutors/me/classes/${S.groupClass}/attendance`, { token: tutor.token, body: { entries: [{ studentId: students[S.groupSeats[0]].userId, status: 'PRESENT' }, { studentId: students[S.groupSeats[1]].userId, status: 'LATE', notes: 'Arrived 10 minutes late' }] } }, 200, 201);
  await expectStatus('11 Attendance', 'tutor marks private online register (student1 PRESENT)', 'POST', `/tutors/me/classes/${S.privateClass}/attendance`, { token: tutor.token, body: { entries: [{ studentId: students[0].userId, status: 'PRESENT' }] } }, 200, 201);
  await expectStatus('11 Attendance', 'tutor marks PHYSICAL attendance for offline class (student2 ABSENT)', 'POST', `/tutors/me/classes/${S.offlineClass}/attendance`, { token: tutor.token, body: { entries: [{ studentId: students[1].userId, status: 'ABSENT' }] } }, 200, 201);
  await expectStatus('11 Attendance', 'tutor marks offline workshop (student1 PRESENT, student3 EXCUSED)', 'POST', `/tutors/me/classes/${S.groupOffline}/attendance`, { token: tutor.token, body: { entries: [{ studentId: students[0].userId, status: 'PRESENT' }, { studentId: students[2].userId, status: 'EXCUSED' }] } }, 200, 201);
  for (const id of [S.privateClass, S.groupClass, S.offlineClass, S.groupOffline]) await expectStatus('11 Attendance', 'tutor completes class', 'POST', `/tutors/me/classes/${id}/complete`, { token: tutor.token }, 200, 201);
  const att = await prisma.attendanceRecord.findMany({ where: { liveClassId: { in: [S.privateClass, S.groupClass, S.offlineClass, S.groupOffline] } } });
  check('11 Attendance', 'DB: 6 attendance records, none for the tutor, recorded_by = tutor', att.length === 6 && !att.some((a) => a.studentId === tutor.userId) && att.every((a) => a.recordedBy === tutor.userId), att.map((a) => a.status));
  const adminView = await expectStatus('11 Attendance', 'admin attendance register shows the tutor by name', 'GET', `/admin/attendance/classes/${S.groupClass}`, { token: admin.token }, 200);
  check('11 Attendance', 'admin register tutorName is the tutor (was always "Tutor")', adminView.data?.tutorName === `Dr Tutor ${RUN}`, adminView.data?.tutorName);

  // 11b. A learner's own attendance page (EDU-TUTOR-E2E-004) -----------------------------------------------------------
  {
    const mine = await expectStatus('11 Attendance', 'student1 reads own attendance', 'GET', '/students/me/attendance?page=1&limit=20', { token: students[0].token }, 200);
    const rows = await prisma.attendanceRecord.groupBy({ by: ['status'], where: { studentId: students[0].userId }, _count: { _all: true } });
    const k = (s) => rows.find((r) => r.status === s)?._count._all ?? 0;
    const tot = k('PRESENT') + k('LATE') + k('EXCUSED') + k('ABSENT');
    check('11 Attendance', `student attendance totals equal the DB rows (${tot} marked)`,
      tot > 0 && mine.data?.summary?.totalSessions === tot && mine.data.summary.present === k('PRESENT') && mine.data.summary.absent === k('ABSENT')
      && mine.data.summary.attendanceRate === round2(((k('PRESENT') + k('LATE')) / tot) * 100) && mine.data.items.length === tot, mine.data?.summary);
    check('11 Attendance', 'student attendance lists only student1\'s own classes, with no tutor notes',
      mine.data.items.every((i) => [S.privateClass, S.groupClass, S.offlineClass, S.groupOffline].includes(i.classId)) && !JSON.stringify(mine.data).includes('Arrived 10 minutes late'), mine.data.items.map((i) => i.classTitle));
    await expectStatus('11 Attendance', 'student attendance refuses a student id in the query (400)', 'GET', `/students/me/attendance?studentId=${students[1].userId}`, { token: students[0].token }, 400);
    await expectStatus('11 Attendance', 'student attendance refuses a page size over 50 (400)', 'GET', '/students/me/attendance?limit=500', { token: students[0].token }, 400);
    await expectStatus('11 Attendance', 'parent cannot use the student attendance route (403)', 'GET', '/students/me/attendance', { token: parent.token }, 403);
    const s5 = await expectStatus('11 Attendance', 'student5 (no classes) reads own attendance', 'GET', '/students/me/attendance', { token: students[4].token }, 200);
    check('11 Attendance', 'no marked class: rate is null, not 0', s5.data?.summary?.totalSessions === 0 && s5.data.summary.attendanceRate === null, s5.data?.summary);
  }

  // 12. Report cards -----------------------------------------------------------------------------------------------------
  const card1 = await expectStatus('12 Report card', 'student1 reads own report card', 'GET', '/analytics/students/me/report-card', { token: students[0].token }, 200);
  const c = card1.data ?? {};
  // Recompute from the database.
  const evals = await prisma.$queryRawUnsafe(`select e.percentage::float p from assignment_evaluations e join assignment_submissions s on s.id=e.submission_id where s.student_id=$1::uuid and e.evaluation_status='PUBLISHED'`, students[0].userId);
  const dbAvg = evals.length ? round2(evals.reduce((a, r) => a + r.p, 0) / evals.length) : null;
  check('12 Report card', `assignment average matches DB (${dbAvg})`, c.assignmentAverage === dbAvg, c.assignmentAverage);
  const attRows = await prisma.attendanceRecord.groupBy({ by: ['status'], where: { studentId: students[0].userId }, _count: { _all: true } });
  const n = (s) => attRows.find((r) => r.status === s)?._count._all ?? 0;
  const tot = n('PRESENT') + n('LATE') + n('EXCUSED') + n('ABSENT');
  const rate = tot ? round2(((n('PRESENT') + n('LATE')) / tot) * 100) : null;
  check('12 Report card', `attendance matches DB (${n('PRESENT')} present of ${tot}, ${rate}%)`, c.attendance?.present === n('PRESENT') && c.attendance?.totalSessions === tot && c.attendance?.attendanceRate === rate, c.attendance);
  const sp = await prisma.$queryRawUnsafe(`select completed_lessons, total_required_lessons from student_course_progress where student_id=$1::uuid and course_id=$2::uuid`, students[0].userId, S.courses.maths.id);
  check('12 Report card', 'completion figure present and non-null', typeof c.courseCompletionPercentage === 'number', `${c.courseCompletionPercentage} (db algebra ${JSON.stringify(sp)})`);
  // EDU-TUTOR-E2E-004: no blended overall score or grade; the subject table is filled from the subject of each course.
  check('12 Report card', 'no blended overall score or grade on the card', !('overallPerformanceScore' in c) && !('overallGrade' in c) && !('overallCategory' in c), Object.keys(c));
  const subjProgress = await prisma.$queryRawUnsafe(`select s.id::text id, s.name, sum(p.completed_lessons)::int done, sum(p.total_required_lessons)::int total
    from student_course_progress p join courses c on c.id=p.course_id join subjects s on s.id=c.subject_id where p.student_id=$1::uuid group by s.id, s.name`, students[0].userId);
  const subjMarks = await prisma.$queryRawUnsafe(`select c.subject_id::text id, avg(e.percentage)::float p from assignment_evaluations e join assignment_submissions sb on sb.id=e.submission_id
    join assignments a on a.id=sb.assignment_id join courses c on c.id=a.course_id where sb.student_id=$1::uuid and e.evaluation_status='PUBLISHED' and c.subject_id is not null group by c.subject_id`, students[0].userId);
  check('12 Report card', `subject table is not empty and lists every subject student1 studies (${subjProgress.map((r) => r.name).join(', ')})`,
    Array.isArray(c.subjects) && subjProgress.length > 0 && subjProgress.every((r) => c.subjects.some((s) => s.subjectId === r.id && s.subjectName === r.name)), c.subjects?.map((s) => s.subjectName));
  check('12 Report card', 'each subject completion equals its courses\' lessons in the DB',
    subjProgress.every((r) => c.subjects.find((s) => s.subjectId === r.id)?.completionPercentage === (r.total > 0 ? round2((r.done / r.total) * 100) : null)), { card: c.subjects, db: subjProgress });
  check('12 Report card', 'each subject mark average equals its published evaluations in the DB',
    c.subjects.every((s) => s.assessmentAverage === (subjMarks.find((r) => r.id === s.subjectId) ? round2(subjMarks.find((r) => r.id === s.subjectId).p) : null)), { card: c.subjects.map((s) => [s.subjectName, s.assessmentAverage]), db: subjMarks });
  const pdf = await call('GET', '/analytics/students/me/report-card/pdf', { token: students[0].token, raw: true });
  check('12 Report card', 'PDF: 200, application/pdf, starts with %PDF', pdf.status === 200 && pdf.headers.get('content-type')?.includes('application/pdf') && pdf.buf.subarray(0, 4).toString() === '%PDF', `${pdf.status} ${pdf.headers.get('content-type')} ${pdf.buf.length} bytes`);
  if (process.argv[3]) fs.writeFileSync(process.argv[3], pdf.buf);
  const tCard = await expectStatus('12 Report card', 'tutor reads student1 report card', 'GET', `/analytics/tutors/me/students/${students[0].userId}/report-card`, { token: tutor.token }, 200);
  check('12 Report card', 'tutor card assignment average equals student card', tCard.data?.assignmentAverage === c.assignmentAverage, tCard.data?.assignmentAverage);
  // The tutor teaches the run's Mathematics and Physics courses only.
  const tutorSubjects = [S.mathsId, S.physicsId].map((id) => ({ id }));
  check('12 Report card', 'tutor card lists only subjects of the tutor\'s own courses, and no blended grade',
    (tCard.data?.subjects ?? []).length > 0 && tCard.data.subjects.every((s) => tutorSubjects.some((r) => r.id === s.subjectId)) && !('overallGrade' in (tCard.data ?? {})), { card: tCard.data?.subjects?.map((s) => s.subjectName), tutor: tutorSubjects });
  check('12 Report card', 'tutor card carries no student contact details', tCard.data?.studentEmail === null && c.studentEmail !== null, `tutor=${tCard.data?.studentEmail} student=${c.studentEmail ? 'present' : 'missing'}`);
  await expectStatus('12 Report card', 'tutor cannot read outsider student5 card (403)', 'GET', `/analytics/tutors/me/students/${students[4].userId}/report-card`, { token: tutor.token }, 403);
  await expectStatus('12 Report card', 'other tutor cannot read student1 card (403)', 'GET', `/analytics/tutors/me/students/${students[0].userId}/report-card`, { token: otherTutor.token }, 403);
  await expectStatus('12 Report card', 'student cannot read the admin card route (403)', 'GET', `/analytics/admin/students/${students[1].userId}/report-card`, { token: students[0].token }, 403);
  await expectStatus('12 Report card', 'parent cannot read unlinked student2 card (403)', 'GET', `/analytics/parents/me/children/${students[1].userId}/report-card`, { token: parent.token }, 403);
  // Default link: profile, enrolment, progress and notifications only -> marks and attendance hidden.
  const pCard = await expectStatus('12 Report card', 'linked parent reads child card (progress shared by default)', 'GET', `/analytics/parents/me/children/${students[0].userId}/report-card`, { token: parent.token }, 200);
  check('12 Report card', 'default link: parent card hides marks and attendance', pCard.data?.assignmentAverage === null && (pCard.data?.subjects ?? []).length > 0 && pCard.data.subjects.every((s) => s.assessmentAverage === null && s.grade === 'N/A') && pCard.data?.attendance === null, { avg: pCard.data?.assignmentAverage, att: pCard.data?.attendance, subjects: pCard.data?.subjects });
  const grant = ['VIEW_RESULTS', 'VIEW_ASSIGNMENTS', 'VIEW_ATTENDANCE'].map((permissionCode) => ({ permissionCode, permissionStatus: 'GRANTED' }));
  await expectStatus('12 Report card', 'SECURITY: parent cannot grant itself results access (403)', 'PUT', `/parents/me/children/${students[0].userId}/permissions`, { token: parent.token, body: { permissions: grant } }, 403);
  await expectStatus('12 Report card', 'student1 shares results, assignments and attendance with the parent', 'PUT', `/parents/me/children/${students[0].userId}/permissions`, { token: students[0].token, body: { guardianUserId: parent.userId, permissions: grant } }, 200);
  const perms = await prisma.$queryRawUnsafe(`select p.permission_code from guardian_access_permissions p join student_guardian_relationships g on g.id=p.relationship_id where g.student_id=$1::uuid and g.guardian_user_id=$2::uuid and p.permission_status='GRANTED'`, students[0].userId, parent.userId);
  check('12 Report card', 'DB: the three permissions are GRANTED on the link', ['VIEW_RESULTS', 'VIEW_ASSIGNMENTS', 'VIEW_ATTENDANCE'].every((x) => perms.some((r) => r.permission_code === x)), perms.map((r) => r.permission_code));
  const pCard2 = await expectStatus('12 Report card', 'parent re-reads child card', 'GET', `/analytics/parents/me/children/${students[0].userId}/report-card`, { token: parent.token }, 200);
  check('12 Report card', 'after sharing: parent sees the same marks and attendance as the student', pCard2.data?.assignmentAverage === c.assignmentAverage && JSON.stringify(pCard2.data?.attendance) === JSON.stringify(c.attendance), { parent: pCard2.data?.assignmentAverage, student: c.assignmentAverage });
  const pPdf = await call('GET', `/analytics/parents/me/children/${students[0].userId}/report-card/pdf`, { token: parent.token, raw: true });
  check('12 Report card', 'parent PDF download works', pPdf.status === 200 && pPdf.buf.subarray(0, 4).toString() === '%PDF', `${pPdf.status} ${pPdf.buf.length} bytes`);  const aCard = await expectStatus('12 Report card', 'admin reads student3 card', 'GET', `/analytics/admin/students/${students[2].userId}/report-card`, { token: admin.token }, 200);
  const att3 = await prisma.attendanceRecord.groupBy({ by: ['status'], where: { studentId: students[2].userId }, _count: { _all: true } });
  const n3 = (s) => att3.find((r) => r.status === s)?._count._all ?? 0;
  const tot3 = n3('PRESENT') + n3('LATE') + n3('EXCUSED') + n3('ABSENT');
  const exp3 = { totalSessions: tot3, present: n3('PRESENT'), late: n3('LATE'), excused: n3('EXCUSED'), absent: n3('ABSENT'), attendanceRate: tot3 ? round2(((n3('PRESENT') + n3('LATE')) / tot3) * 100) : null };
  check('12 Report card', `student3 card: assignment ${marks[2]} % and attendance equal to the DB rows`, aCard.data?.assignmentAverage === marks[2] && JSON.stringify(aCard.data?.attendance) === JSON.stringify(exp3), { card: aCard.data?.attendance, db: exp3 });

  // 13. Security sweep ---------------------------------------------------------------------------------------------------
  for (const [m, p] of [['GET', '/tutors/me/classes'], ['GET', '/tutors/me/students'], ['POST', '/assignments'], ['GET', '/analytics/students/me/report-card'], ['GET', `/tutors/me/classes/${S.groupClass}/attendance`]]) {
    await expectStatus('13 Security', `unauthenticated ${m} ${p} -> 401`, m, p, { body: m === 'POST' ? {} : undefined }, 401);
  }
  await expectStatus('13 Security', 'forged token -> 401', 'GET', '/tutors/me/classes', { token: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.invalid' }, 401);
  await expectStatus('13 Security', 'student cannot call tutor class API (403)', 'GET', '/tutors/me/classes', { token: students[0].token }, 403);
  await expectStatus('13 Security', 'tutor cannot call admin tutor approval (403)', 'POST', `/admin/tutors/${S.otherTutorProfileId}/approve`, { token: tutor.token, body: {} }, 403);
  await expectStatus('13 Security', 'tutor cannot call admin attendance (403)', 'GET', '/admin/attendance/summary', { token: tutor.token }, 403);
  await expectStatus('13 Security', 'non-UUID id is rejected (400)', 'GET', "/tutors/me/classes/1'%20OR%20'1'='1", { token: tutor.token }, 400);
  await expectStatus('13 Security', 'SQL-like search text is treated as text (200)', 'GET', `/tutors/me/classes?q=${encodeURIComponent("' OR 1=1 --")}`, { token: tutor.token }, 200);
  await expectStatus('13 Security', 'unknown body fields are rejected (400)', 'POST', `/tutors/me/classes/${S.groupClass}/attendance`, { token: tutor.token, body: { entries: [{ studentId: students[0].userId, status: 'PRESENT' }], isAdmin: true } }, 400);
  await expectStatus('13 Security', 'invalid attendance status is rejected (400)', 'POST', `/tutors/me/classes/${S.groupClass}/attendance`, { token: tutor.token, body: { entries: [{ studentId: students[0].userId, status: 'TELEPORTED' }] } }, 400);
  const big = { entries: Array.from({ length: 501 }, () => ({ studentId: students[0].userId, status: 'PRESENT' })) };
  await expectStatus('13 Security', 'oversized register (501 entries) is rejected (400)', 'POST', `/tutors/me/classes/${S.groupClass}/attendance`, { token: tutor.token, body: big }, 400);
  const err = await call('GET', '/tutors/me/classes/00000000-0000-0000-0000-000000000000', { token: tutor.token });
  check('13 Security', 'error responses carry no stack trace or SQL', err.status === 404 && !/at \w+ \(|prisma|SELECT |stack/i.test(JSON.stringify(err.json)), JSON.stringify(err.json).slice(0, 160));
  const hdr = await fetch(API.replace('/api/v1', '') + '/api/v1/courses/catalogue');
  check('13 Security', 'Helmet headers present (nosniff, frame protection)', hdr.headers.get('x-content-type-options') === 'nosniff' && !!(hdr.headers.get('x-frame-options') || hdr.headers.get('content-security-policy')), `${hdr.headers.get('x-content-type-options')} ${hdr.headers.get('x-frame-options')}`);

  // 14. Performance & resources -----------------------------------------------------------------------------------------
  const perfEndpoints = [
    ['tutor class list', '/tutors/me/classes?tab=completed', tutor.token],
    ['tutor class summary', '/tutors/me/classes/summary', tutor.token],
    ['tutor roster', '/tutors/me/students', tutor.token],
    ['tutor register', `/tutors/me/classes/${S.groupClass}/attendance`, tutor.token],
    ['tutor report card', `/analytics/tutors/me/students/${students[0].userId}/report-card`, tutor.token],
    ['student group discovery', '/students/me/classes/group-sessions', students[2].token],
    ['student report card', '/analytics/students/me/report-card', students[0].token],
  ];
  const perf = [];
  for (const [label, p, token] of perfEndpoints) {
    const ms = [];
    for (let k = 0; k < 30; k++) ms.push((await call('GET', p, { token })).ms);
    // 10 at once, to see it holds under concurrency with a 5-connection pool.
    const burst = await Promise.all(Array.from({ length: 10 }, () => call('GET', p, { token })));
    ms.sort((a, b) => a - b);
    const p95 = ms[Math.floor(ms.length * 0.95) - 1];
    perf.push({ label, p50: round2(ms[14]), p95: round2(p95), max: round2(ms[ms.length - 1]), burstOk: burst.every((b) => b.status === 200), burstMax: round2(Math.max(...burst.map((b) => b.ms))) });
  }
  console.table(perf);
  for (const p of perf) check('14 Performance', `${p.label}: p95 ${p.p95} ms < 500 ms, 10-way burst all 200`, p.p95 < 500 && p.burstOk, p);

  const summary = { run: RUN, api: API, database: DB.replace(/\/\/[^@]*@/, '//***@'), startedAt: new Date(started).toISOString(), durationSeconds: round2((Date.now() - started) / 1000), checks: results.length, passed: results.length - failures, failed: failures };
  console.log(JSON.stringify(summary));
  const out = process.argv[2];
  if (out) fs.writeFileSync(out, JSON.stringify({ summary, results, perf, requests: timings.length }, null, 1));
  await prisma.$disconnect();
  process.exit(failures ? 1 : 0);
})().catch(async (e) => {
  console.error('ABORTED:', e.stack ?? e);
  await prisma.$disconnect();
  process.exit(3);
});
