/**
 * EDU-TUTORS-PERF-001: the /admin/tutors list, detail, summary and performance queries are single SQL statements, so
 * they are tested against a real database. Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL
 * built from infra/database/migrations. Every record is created here and found again by a per-run marker.
 */
import { PrismaService } from '../../../database/prisma.service';
import { tutorCourseIds } from '../../learning-content/tutor-course-access';
import { AdminTutorManagementService } from '../../tutors/admin-tutor-management.service';
import { AcademicOversightService } from '../academic-oversight.service';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('admin tutors page queries (real database)', () => {
  let prisma: PrismaService;
  let oversight: AcademicOversightService;
  let admin: AdminTutorManagementService;
  const run = `tp${Date.now().toString(36)}`;
  let asha: string; // tutor with a profile, a direct course, a group course, classes, documents
  let ashaProfile: string;
  let bare: string; // tutor account without a tutor profile
  let suspended: string;
  let deleted: string;
  let student: string;
  let direct: string;
  let viaGroup: string;

  const id = async (sql: string, ...args: unknown[]) => (await prisma.$queryRawUnsafe<{ id: string }[]>(sql, ...args))[0].id;
  const exec = (sql: string, ...args: unknown[]) => prisma.$executeRawUnsafe(sql, ...args);
  const user = async (name: string, first: string, last: string, role: string, createdAt: string, profile = true) => {
    const userId = await id(
      `insert into users (email, normalized_email, password_hash, created_at) values ($1,$1,'x',$2::timestamptz) returning id::text`,
      `${run}-${name}@example.test`,
      createdAt,
    );
    if (profile) await exec(`insert into user_profiles (user_id, first_name, last_name) values ($1::uuid,$2,$3)`, userId, first, last);
    await exec(`insert into roles (code, name) values ($1,$1) on conflict (code) do nothing`, role);
    await exec(`insert into user_roles (user_id, role_id) select $1::uuid, id from roles where code=$2`, userId, role);
    return userId;
  };
  const list = (q: Record<string, unknown>) => oversight.tutors({ search: run, ...q } as never);

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    oversight = new AcademicOversightService(prisma);
    admin = new AdminTutorManagementService(prisma, {} as never);

    asha = await user('asha', 'Asha', `Rao${run}`, 'TUTOR', '2026-01-05T00:00:00Z');
    bare = await user('bare', 'Bare', `Tutor${run}`, 'TUTOR', '2026-01-04T00:00:00Z');
    suspended = await user('susp', 'Sam', `Stop${run}`, 'TUTOR', '2026-01-03T00:00:00Z');
    deleted = await user('gone', 'Gone', `Away${run}`, 'TUTOR', '2026-01-02T00:00:00Z');
    student = await user('student', 'Stu', `Dent${run}`, 'STUDENT', '2026-01-01T00:00:00Z');
    await exec(`update users set account_status='SUSPENDED' where id=$1::uuid`, suspended);
    await exec(`update users set deleted_at=now() where id=$1::uuid`, deleted);
    await exec(`insert into tutor_profiles (user_id, verification_status) values ($1::uuid,'APPROVED')`, suspended);
    await exec(`insert into tutor_profiles (user_id) values ($1::uuid)`, deleted);
    ashaProfile = await id(
      `insert into tutor_profiles (user_id, verification_status, professional_display_name, headline, experience_years)
       values ($1::uuid,'UNDER_REVIEW',$2,'Algebra',7) returning id::text`,
      asha,
      `Dr Asha ${run}`,
    );

    const subjectId = await id(`insert into subjects (code, name, subject_category, updated_at) values ($1,'Perf','GENERAL',now()) returning id::text`, run);
    const course = (code: string, title: string) =>
      id(`insert into courses (course_code, title, slug, subject_id, status, updated_at) values ($1,$2,$1,$3::uuid,'PUBLISHED',now()) returning id::text`, code, title, subjectId);
    direct = await course(`${run}-a`, `A course ${run}`);
    viaGroup = await course(`${run}-b`, `B course ${run}`);
    await exec(
      `insert into tutor_subject_expertise (tutor_id, education_pathway_id, subject_id, course_id) select $1::uuid, id, $2::uuid, $3::uuid from education_pathways limit 1`,
      ashaProfile, subjectId, direct,
    );
    const group = await id(
      `insert into academic_groups (group_code, group_name, group_type, status, course_id) values ($1,'G','BATCH','ACTIVE',$2::uuid) returning id::text`,
      `G-${run}`, viaGroup,
    );
    await exec(`insert into group_instructors (group_id, instructor_id, assigned_from, status) values ($1::uuid,$2::uuid,'2020-01-01','ACTIVE')`, group, asha);

    // The student is enrolled twice in the direct course (dropped, then active) and once, pending, in the group course.
    await exec(`insert into student_course_enrolments (student_id, course_id, enrolment_source, status) values ($1::uuid,$2::uuid,'DIRECT','DROPPED')`, student, direct);
    await exec(`insert into student_course_enrolments (student_id, course_id, enrolment_source, status) values ($1::uuid,$2::uuid,'DIRECT','ACTIVE')`, student, direct);
    await exec(`insert into student_course_enrolments (student_id, course_id, enrolment_source, status) values ($1::uuid,$2::uuid,'DIRECT','PENDING')`, student, viaGroup);

    // Classes are stored against the tutor PROFILE id (live_classes.tutor_id references tutor_profiles).
    for (const [status, days] of [['COMPLETED', -3], ['COMPLETED', -2], ['CANCELLED', -1], ['SCHEDULED', 2]] as const) {
      await exec(
        `insert into live_classes (tutor_id, title, provider_code, scheduled_start_at, scheduled_end_at, status)
         values ($1::uuid,'C','NONE', now() + ($2 || ' days')::interval, now() + ($2 || ' days')::interval + interval '1 hour', $3)`,
        ashaProfile, String(days), status,
      );
    }
    await exec(`insert into tutor_availability_rules (tutor_id, rule_name, effective_from) values ($1::uuid,'Weekdays',current_date)`, ashaProfile);
    await exec(`insert into tutor_qualifications (tutor_id, qualification_name, institution_name, completion_year) values ($1::uuid,'MSc','Uni',2015)`, ashaProfile);
    await exec(`insert into tutor_languages (tutor_id, language_code, proficiency_level, is_primary) values ($1::uuid,'en','NATIVE',true)`, ashaProfile);
    await exec(
      `insert into tutor_documents (tutor_id, document_type, document_name, storage_reference, mime_type, file_size)
       values ($1::uuid,'ID_PROOF','id.pdf','private/SECRET-STORAGE-REF.pdf','application/pdf',1000)`,
      ashaProfile,
    );
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('lists only live tutor accounts, newest first, with names and counts', async () => {
    const found = await list({});
    expect(found.items.map((i) => i.id)).toEqual([asha, bare, suspended]);
    expect(found.total).toBe(3);
    const [a, b] = found.items;
    // The professional display name wins over the personal name.
    expect(a).toMatchObject({ name: `Dr Asha ${run}`, verificationStatus: 'UNDER_REVIEW', accountStatus: 'ACTIVE' });
    // Both courses count (direct and group); the student counts once, and only for the active enrolment.
    expect(a.courses).toBe((await tutorCourseIds(prisma, asha)).length);
    expect(a).toMatchObject({ courses: 2, students: 1 });
    // A tutor account without a profile still appears, with nothing taught.
    expect(b).toMatchObject({ name: `Bare Tutor${run}`, verificationStatus: null, courses: 0, students: 0 });
  });

  it('applies every search word, the filters and paging on the server', async () => {
    expect((await list({ search: `asha rao${run}` })).items.map((i) => i.id)).toEqual([asha]);
    expect((await list({ search: `${run}-susp@` })).items.map((i) => i.id)).toEqual([suspended]);
    expect((await list({ search: `${run} nobody` })).total).toBe(0);
    // A wildcard in the search is matched literally, not as "anything".
    expect((await list({ search: `${run} %` })).total).toBe(0);
    expect((await list({ search: `${run} _` })).total).toBe(0);
    expect((await list({ accountStatus: 'SUSPENDED' })).items.map((i) => i.id)).toEqual([suspended]);
    expect((await list({ verificationStatus: 'APPROVED' })).items.map((i) => i.id)).toEqual([suspended]);

    const one = await list({ limit: 1, page: 2 });
    expect(one).toMatchObject({ total: 3, page: 2, limit: 1 });
    expect(one.items.map((i) => i.id)).toEqual([bare]);
    // Past the last page there are no rows to carry the total, and it is still right.
    expect(await list({ limit: 2, page: 5 })).toMatchObject({ items: [], total: 3 });
  });

  it('shows a tutor’s whole page in one answer, with documents but never their storage location', async () => {
    const t = await oversight.tutor(asha);
    expect(t).toMatchObject({ id: asha, name: `Dr Asha ${run}`, accountStatus: 'ACTIVE' });
    expect(t.profile).toMatchObject({ id: ashaProfile, headline: 'Algebra', experienceYears: 7, verificationStatus: 'UNDER_REVIEW' });
    expect(t.courses.map((c) => c.courseId).sort()).toEqual((await tutorCourseIds(prisma, asha)).sort());
    expect(t.courses).toEqual([
      { courseId: direct, title: `A course ${run}`, status: 'PUBLISHED', enrolled: 1, assignedThrough: 'DIRECT' },
      { courseId: viaGroup, title: `B course ${run}`, status: 'PUBLISHED', enrolled: 0, assignedThrough: 'GROUP' },
    ]);
    expect(t.verification).toMatchObject({
      qualifications: [{ qualificationName: 'MSc', institutionName: 'Uni', completionYear: 2015 }],
      languages: [{ languageCode: 'en', proficiencyLevel: 'NATIVE' }],
      documents: [{ documentName: 'id.pdf', mimeType: 'application/pdf', fileSize: 1000, verificationStatus: 'PENDING' }],
      reviews: [],
      expertiseCount: 1,
      experienceCount: 0,
    });
    expect(t.verification!.documents[0].uploadedAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    expect(JSON.stringify(t)).not.toMatch(/SECRET-STORAGE-REF|storageReference|password/i);
  });

  it('counts classes by the tutor profile, as they are stored (they were always shown as 0)', async () => {
    const expected = {
      classes: { conducted: 2, completed: 2, cancelled: 1, upcoming: 1, total: 4 },
      evaluationsCompleted: 0,
      reviews: { averageRating: null, reviewCount: 0 },
      availabilityRulesCount: 1,
    };
    expect((await oversight.tutor(asha)).performance).toEqual(expected);
    // The performance endpoint answers by profile id or user id, with the same counts.
    expect(await admin.getPerformance(ashaProfile)).toEqual({ tutorId: ashaProfile, userId: asha, ...expected });
    expect(await admin.getPerformance(asha)).toEqual({ tutorId: ashaProfile, userId: asha, ...expected });
  });

  it('refuses students, deleted tutors and missing profiles', async () => {
    await expect(oversight.tutor(student)).rejects.toThrow('Tutor not found.');
    await expect(oversight.tutor(deleted)).rejects.toThrow('Tutor not found.');
    await expect(admin.getPerformance(deleted)).rejects.toThrow('Tutor profile not found');
    await expect(admin.getPerformance(bare)).rejects.toThrow('Tutor profile not found');
    const t = await oversight.tutor(bare);
    expect(t).toMatchObject({ profile: null, performance: null, verification: null, courses: [] });
  });

  it('summarises tutors exactly as counted directly', async () => {
    const summary = await admin.getSummary();
    const [direct] = await prisma.$queryRawUnsafe<Record<string, number>[]>(`
      select count(*)::int as total,
             count(*) filter (where tp.verification_status in ('SUBMITTED','UNDER_REVIEW','ADDITIONAL_INFORMATION_REQUIRED'))::int as pending,
             count(*) filter (where tp.verification_status = 'APPROVED')::int as approved,
             count(*) filter (where tp.verification_status = 'REJECTED')::int as rejected,
             count(*) filter (where tp.verification_status = 'SUSPENDED')::int as suspended_profiles,
             (select count(*)::int from users u where u.deleted_at is null and u.account_status in ('SUSPENDED','LOCKED')
                and exists (select 1 from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = u.id and ur.status = 'ACTIVE' and r.code = 'TUTOR')) as suspended_accounts
        from tutor_profiles tp join users u on u.id = tp.user_id where u.deleted_at is null`);
    expect(summary).toEqual({
      totalTutors: direct.total,
      pendingVerification: direct.pending,
      approvedTutors: direct.approved,
      rejectedApplications: direct.rejected,
      suspendedTutors: Math.max(direct.suspended_profiles, direct.suspended_accounts),
    });
    expect(summary.totalTutors).toBeGreaterThanOrEqual(2);
  });
});
