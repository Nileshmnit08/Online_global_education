import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { PENDING_IN_DATABASE } from '../learning-content/review-decision';
import { teachingSourceSql, teachingStatsSql, tutorCourseIds } from '../learning-content/tutor-course-access';
import { toTutorPerformance, tutorPerformanceSql } from '../tutors/tutor-performance.sql';
import { EnrolmentListQueryDto, PageQueryDto, StudentListQueryDto, TutorListQueryDto } from './academic-oversight.dto';
import {
  AWAITING_REVIEW,
  ENROLLED_STATUSES,
  examState,
  pairKey,
  personName,
  progressByPair,
  progressView,
  rate,
  submissionState,
} from './academic-oversight.rules';

const person = {
  id: true,
  email: true,
  accountStatus: true,
  createdAt: true,
  profile: { select: { displayName: true, firstName: true, lastName: true } },
} satisfies Prisma.UserSelect;

const holding = (code: string): Prisma.UserWhereInput => ({ deletedAt: null, userRoles: { some: { role: { code } } } });

const searchWords = (search?: string) => search?.trim().split(/\s+/).filter(Boolean) ?? [];

/** Every word of the search must appear in the email or a name, so "asha rao" finds Asha Rao. */
const matching = (search?: string): Prisma.UserWhereInput[] =>
  searchWords(search).map((word) => {
    const contains = { contains: word, mode: 'insensitive' as const };
    return {
      OR: [
        { email: contains },
        { profile: { is: { OR: [{ firstName: contains }, { lastName: contains }, { displayName: contains }] } } },
      ],
    };
  });

/** Extra `and ...` conditions for a raw where clause; nothing when there are none. */
const andAll = (conditions: Prisma.Sql[]) => (conditions.length ? Prisma.join(conditions, ' ') : Prisma.empty);

/** A timestamp as the API writes dates everywhere else (ISO 8601, UTC), for a value built inside a json object. */
const utc = (column: Prisma.Sql) => Prisma.sql`to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

interface PersonColumns { display_name: string | null; first_name: string | null; last_name: string | null }
/** The user-profile name columns of a raw row, in the shape `personName` reads; null when the user has no profile. */
const profileOf = (r: PersonColumns) =>
  r.first_name === null ? null : { displayName: r.display_name, firstName: r.first_name, lastName: r.last_name };

interface TutorListRow extends PersonColumns {
  id: string; email: string | null; account_status: string; created_at: Date; total: number;
  professional_display_name: string | null; verification_status: string | null; courses: number; students: number;
}

interface TutorDetailRow extends PersonColumns {
  id: string; email: string | null; account_status: string; created_at: Date;
  profile: {
    id: string; displayName: string | null; headline: string | null; bio: string | null; experienceYears: number;
    verificationStatus: string; profileStatus: string;
    performance: Parameters<typeof toTutorPerformance>[0];
    verification: {
      qualifications: { id: string; qualificationName: string; institutionName: string; completionYear: number | null }[];
      experienceCount: number;
      expertiseCount: number;
      languages: { id: string; languageCode: string; proficiencyLevel: string | null }[];
      documents: {
        id: string; documentType: string; documentName: string; mimeType: string | null; fileSize: number | null;
        verificationStatus: string; rejectionReason: string | null; uploadedAt: string;
      }[];
      reviews: { id: string; reviewStatus: string; reviewNotes: string | null; additionalInformationRequested: string | null; reviewedAt: string }[];
    };
  } | null;
  courses: { courseId: string; title: string; status: string; enrolled: number; assignedThrough: 'DIRECT' | 'GROUP' }[];
}

const paging = (q: PageQueryDto) => {
  const page = q.page ?? 1;
  const limit = q.limit ?? 20;
  return { page, limit, skip: (page - 1) * limit, take: limit };
};

/** Read-only academic records for administrators. Nothing here creates, changes or releases anything. */
@Injectable()
export class AcademicOversightService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------------------------------------------------------------------------
  // Dashboard
  // ---------------------------------------------------------------------------

  async summary() {
    const [students, tutors, byStatus, activeEnrolments, completed, pendingApprovals, pendingSubmissions, registrations, enrolments, courses, audit] =
      await Promise.all([
        this.prisma.user.count({ where: holding('STUDENT') }),
        this.prisma.user.count({ where: holding('TUTOR') }),
        this.prisma.course.groupBy({ by: ['status'], _count: { _all: true } }),
        this.prisma.studentCourseEnrolment.count({ where: { status: 'ACTIVE' } }),
        this.prisma.studentCourseProgress.findMany({
          where: { courseStatus: 'COMPLETED' },
          select: { studentId: true, courseId: true },
          distinct: ['studentId', 'courseId'],
        }),
        this.prisma.contentPublicationReview.count({ where: { decision: PENDING_IN_DATABASE } }),
        this.prisma.assignmentSubmission.count({
          where: { submissionStatus: { in: AWAITING_REVIEW }, evaluations: { none: { evaluationStatus: 'PUBLISHED' } } },
        }),
        this.prisma.user.findMany({ where: holding('STUDENT'), select: person, orderBy: { createdAt: 'desc' }, take: 5 }),
        this.prisma.studentCourseEnrolment.findMany({ orderBy: { createdAt: 'desc' }, take: 5 }),
        this.prisma.course.findMany({
          orderBy: { updatedAt: 'desc' },
          take: 5,
          select: { id: true, title: true, status: true, updatedAt: true },
        }),
        this.prisma.contentAuditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 8 }),
      ]);

    const [names, titles] = await Promise.all([
      this.names([...enrolments.map((e) => e.studentId), ...audit.map((a) => a.actorUserId)]),
      this.titles(enrolments.map((e) => e.courseId)),
    ]);
    const count = (status: string) => byStatus.find((g) => g.status === status)?._count._all ?? 0;

    return {
      students,
      tutors,
      courses: {
        total: byStatus.reduce((sum, g) => sum + g._count._all, 0),
        published: count('PUBLISHED'),
        draft: count('DRAFT'),
      },
      activeEnrolments,
      completedCourses: completed.length,
      pendingApprovals,
      pendingAssignmentReviews: pendingSubmissions,
      recentRegistrations: registrations.map((u) => ({ id: u.id, name: personName(u.profile), email: u.email, registeredAt: u.createdAt })),
      recentEnrolments: enrolments.map((e) => ({
        id: e.id,
        studentId: e.studentId,
        studentName: names.get(e.studentId) ?? null,
        courseId: e.courseId,
        courseTitle: titles.get(e.courseId) ?? '',
        status: e.status,
        enrolledAt: e.createdAt,
      })),
      recentCourses: courses,
      activity: audit.map((a) => ({
        id: a.id,
        action: a.actionType,
        entityType: a.entityType,
        actorName: names.get(a.actorUserId) ?? null,
        at: a.createdAt,
      })),
    };
  }

  // ---------------------------------------------------------------------------
  // Students
  // ---------------------------------------------------------------------------

  async students(query: StudentListQueryDto) {
    const { page, limit, skip, take } = paging(query);
    const and: Prisma.UserWhereInput[] = [holding('STUDENT'), ...matching(query.search)];
    if (query.enrolmentStatus) {
      // Course enrolments have no relation to users in the schema, so the matching students are looked up first.
      const ids = await this.prisma.studentCourseEnrolment.findMany({
        where: { status: query.enrolmentStatus },
        select: { studentId: true },
        distinct: ['studentId'],
      });
      and.push({ id: { in: ids.map((r) => r.studentId) } });
    }
    const where: Prisma.UserWhereInput = { AND: and };

    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({ where, select: person, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.user.count({ where }),
    ]);
    const ids = rows.map((r) => r.id);
    const [enrolments, progress] = await Promise.all([
      this.prisma.studentCourseEnrolment.findMany({ where: { studentId: { in: ids } }, select: { studentId: true, courseId: true, status: true } }),
      this.prisma.studentCourseProgress.findMany({ where: { studentId: { in: ids } } }),
    ]);
    const best = progressByPair(progress);

    return {
      items: rows.map((u) => {
        const own = enrolments.filter((e) => e.studentId === u.id && ENROLLED_STATUSES.includes(e.status));
        const courses = new Map(own.map((e) => [e.courseId, progressView(best.get(pairKey(u.id, e.courseId)), e.status)]));
        return {
          id: u.id,
          name: personName(u.profile),
          email: u.email,
          accountStatus: u.accountStatus,
          registeredAt: u.createdAt,
          enrolledCourses: courses.size,
          completedCourses: [...courses.values()].filter((v) => v.completionStatus === 'COMPLETED').length,
        };
      }),
      total,
      page,
      limit,
    };
  }

  async student(studentId: string) {
    const user = await this.prisma.user.findFirst({ where: { id: studentId, ...holding('STUDENT') }, select: person });
    if (!user) throw new NotFoundException('Student not found.');

    const [enrolments, progress, submissions, attempts, certificates] = await Promise.all([
      this.prisma.studentCourseEnrolment.findMany({ where: { studentId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.studentCourseProgress.findMany({ where: { studentId } }),
      this.prisma.assignmentSubmission.findMany({
        where: { studentId },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          attemptNumber: true,
          submissionStatus: true,
          submittedAt: true,
          isLate: true,
          assignment: { select: { title: true, courseId: true } },
          evaluations: {
            orderBy: { evaluatedAt: 'desc' },
            select: { evaluationStatus: true, marksObtained: true, maximumMarks: true, publishedAt: true },
          },
        },
      }),
      this.prisma.examinationAttempt.findMany({
        where: { studentId },
        orderBy: { startedAt: 'desc' },
        take: 100,
        // Never the questions or answers: only where the attempt stands.
        select: {
          id: true,
          attemptNumber: true,
          attemptStatus: true,
          resultStatus: true,
          submittedAt: true,
          examination: { select: { title: true, courseId: true } },
          result: { select: { marksObtained: true, totalMarks: true, percentage: true, passStatus: true, publishedAt: true } },
        },
      }),
      this.prisma.certificate.findMany({
        where: { studentId },
        orderBy: { issuedAt: 'desc' },
        select: { id: true, certificateNumber: true, courseTitle: true, status: true, issuedAt: true, revokedAt: true },
      }),
    ]);

    const titles = await this.titles([
      ...enrolments.map((e) => e.courseId),
      ...submissions.map((s) => s.assignment.courseId),
      ...attempts.map((a) => a.examination.courseId).filter((c): c is string => !!c),
    ]);
    const best = progressByPair(progress);

    return {
      id: user.id,
      name: personName(user.profile),
      email: user.email,
      accountStatus: user.accountStatus,
      registeredAt: user.createdAt,
      enrolments: enrolments.map((e) => ({
        id: e.id,
        courseId: e.courseId,
        courseTitle: titles.get(e.courseId) ?? '',
        status: e.status,
        source: e.enrolmentSource,
        enrolledAt: e.createdAt,
        endedAt: e.actualEndDate,
        ...progressView(best.get(pairKey(studentId, e.courseId)), e.status),
      })),
      assignments: submissions.map((s) => {
        const state = submissionState(s);
        const released = s.evaluations.find((e) => e.evaluationStatus === 'PUBLISHED');
        return {
          id: s.id,
          title: s.assignment.title,
          courseTitle: titles.get(s.assignment.courseId) ?? '',
          attemptNumber: s.attemptNumber,
          submittedAt: s.submittedAt,
          isLate: s.isLate,
          state,
          marks: released ? Number(released.marksObtained) : null,
          maximumMarks: released ? Number(released.maximumMarks) : null,
        };
      }),
      examinations: attempts.map((a) => {
        const state = examState(a);
        const result = state === 'RELEASED' ? a.result : null;
        return {
          id: a.id,
          title: a.examination.title,
          courseTitle: (a.examination.courseId && titles.get(a.examination.courseId)) || null,
          attemptNumber: a.attemptNumber,
          submittedAt: a.submittedAt,
          state,
          marks: result ? Number(result.marksObtained) : null,
          maximumMarks: result ? Number(result.totalMarks) : null,
          percentage: result ? Number(result.percentage) : null,
          passStatus: result?.passStatus ?? null,
        };
      }),
      certificates,
    };
  }

  // ---------------------------------------------------------------------------
  // Tutors
  // ---------------------------------------------------------------------------

  /**
   * One page of tutors with their course and student counts, in one statement: the filtered, ordered page, its total
   * (a window count, taken before the page is cut) and the teaching counts of the tutors on it. With one pooled
   * connection each statement is a round trip to the database, and this list used to take five.
   */
  async tutors(query: TutorListQueryDto) {
    const { page, limit, skip, take } = paging(query);
    const filters: Prisma.Sql[] = [
      ...(query.accountStatus ? [Prisma.sql`and u.account_status = ${query.accountStatus}`] : []),
      ...(query.verificationStatus ? [Prisma.sql`and tp.verification_status = ${query.verificationStatus}`] : []),
      ...(query.fromDate ? [Prisma.sql`and u.created_at >= ${new Date(`${query.fromDate.slice(0, 10)}T00:00:00.000Z`)}`] : []),
      ...(query.toDate ? [Prisma.sql`and u.created_at <= ${new Date(`${query.toDate.slice(0, 10)}T23:59:59.999Z`)}`] : []),
      // Every word must appear in the email or a name, so "asha rao" finds Asha Rao. Wildcards are matched literally.
      ...searchWords(query.search).map((word) => {
        const like = `%${word.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
        return Prisma.sql`and (u.email ilike ${like} or up.first_name ilike ${like} or up.last_name ilike ${like} or up.display_name ilike ${like})`;
      }),
    ];
    const rows = await this.prisma.$queryRaw<TutorListRow[]>(Prisma.sql`
      with page as (
        select u.id, u.email, u.account_status, u.created_at, count(*) over () as total
          from users u
          left join user_profiles up on up.user_id = u.id
          left join tutor_profiles tp on tp.user_id = u.id
         where u.deleted_at is null
           and exists (select 1 from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = u.id and r.code = 'TUTOR')
           ${andAll(filters)}
         order by u.created_at desc, u.id desc
         offset ${skip} limit ${take}
      ),
      mine as (select tp.user_id, tp.id as profile_id from tutor_profiles tp join page p on p.id = tp.user_id),
      stats as (${teachingStatsSql(ENROLLED_STATUSES)})
      select p.id::text as id, p.email, p.account_status, p.created_at, p.total::int as total,
             up.display_name, up.first_name, up.last_name, tp.professional_display_name, tp.verification_status,
             coalesce(s.courses, 0) as courses, coalesce(s.students, 0) as students
        from page p
        left join user_profiles up on up.user_id = p.id
        left join tutor_profiles tp on tp.user_id = p.id
        left join stats s on s.user_id = p.id
       order by p.created_at desc, p.id desc`);

    // A page past the end has no rows to carry the total, so only then is it counted on its own.
    const total = rows[0]?.total ?? (skip > 0 ? await this.countTutors(filters) : 0);
    const items = rows.map((r) => ({
      id: r.id,
      name: r.professional_display_name ?? personName(profileOf(r)),
      email: r.email,
      accountStatus: r.account_status,
      verificationStatus: r.verification_status,
      courses: r.courses,
      students: r.students,
      registeredAt: r.created_at,
    }));
    return { items, total, page, limit };
  }

  private async countTutors(filters: Prisma.Sql[]) {
    const [{ total }] = await this.prisma.$queryRaw<{ total: number }[]>(Prisma.sql`
      select count(*)::int as total
        from users u
        left join user_profiles up on up.user_id = u.id
        left join tutor_profiles tp on tp.user_id = u.id
       where u.deleted_at is null
         and exists (select 1 from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = u.id and r.code = 'TUTOR')
         ${andAll(filters)}`);
    return total;
  }

  /**
   * Everything the admin tutor page shows, in one statement: the account, the tutor profile, the courses taught (the
   * course-access rule) with enrolled students, the verification records and the teaching counts. It used to be three
   * requests made one after another (detail, then performance, then review), 25 statements in all.
   * Documents are listed without their storage reference: opening one goes through the audited access endpoint.
   */
  async tutor(userId: string) {
    const [row] = await this.prisma.$queryRaw<TutorDetailRow[]>(Prisma.sql`
      with u as (
        select u.id, u.email, u.account_status, u.created_at
          from users u
         where u.id = ${userId}::uuid and u.deleted_at is null
           and exists (select 1 from user_roles ur join roles r on r.id = ur.role_id where ur.user_id = u.id and r.code = 'TUTOR')
      ),
      tp as (select tp.* from tutor_profiles tp join u on u.id = tp.user_id),
      mine as (select tp.user_id, tp.id as profile_id from tp),
      taught as (select distinct course_id from (${teachingSourceSql()}) s)
      select u.id::text as id, u.email, u.account_status, u.created_at,
             up.display_name, up.first_name, up.last_name,
             (select json_build_object(
                 'id', tp.id, 'displayName', tp.professional_display_name, 'headline', tp.headline, 'bio', tp.professional_bio,
                 'experienceYears', tp.experience_years, 'verificationStatus', tp.verification_status, 'profileStatus', tp.profile_status,
                 'performance', ${tutorPerformanceSql(Prisma.sql`tp.id`, Prisma.sql`tp.user_id`)},
                 'verification', json_build_object(
                   'qualifications', coalesce((select json_agg(json_build_object('id', q.id, 'qualificationName', q.qualification_name,
                       'institutionName', q.institution_name, 'completionYear', q.completion_year) order by q.created_at desc)
                     from tutor_qualifications q where q.tutor_id = tp.id), '[]'::json),
                   'experienceCount', (select count(*) from tutor_experience x where x.tutor_id = tp.id),
                   'expertiseCount', (select count(*) from tutor_subject_expertise x where x.tutor_id = tp.id),
                   'languages', coalesce((select json_agg(json_build_object('id', l.id, 'languageCode', l.language_code,
                       'proficiencyLevel', l.proficiency_level) order by l.is_primary desc, l.language_code)
                     from tutor_languages l where l.tutor_id = tp.id), '[]'::json),
                   'documents', coalesce((select json_agg(json_build_object('id', d.id, 'documentType', d.document_type,
                       'documentName', d.document_name, 'mimeType', d.mime_type, 'fileSize', d.file_size,
                       'verificationStatus', d.verification_status, 'rejectionReason', d.rejection_reason,
                       'uploadedAt', ${utc(Prisma.sql`d.uploaded_at`)}) order by d.uploaded_at desc)
                     from tutor_documents d where d.tutor_id = tp.id), '[]'::json),
                   'reviews', coalesce((select json_agg(json_build_object('id', v.id, 'reviewStatus', v.review_status,
                       'reviewNotes', v.review_notes, 'additionalInformationRequested', v.additional_information_requested,
                       'reviewedAt', ${utc(Prisma.sql`v.reviewed_at`)}) order by v.reviewed_at desc)
                     from tutor_verification_reviews v where v.tutor_id = tp.id), '[]'::json)))
                from tp) as profile,
             coalesce((select json_agg(json_build_object(
                 'courseId', c.id, 'title', c.title, 'status', c.status,
                 'enrolled', (select count(distinct e.student_id) from student_course_enrolments e
                               where e.course_id = c.id and e.status = any(${ENROLLED_STATUSES}::text[])),
                 'assignedThrough', case when exists (select 1 from tutor_subject_expertise x join tp on tp.id = x.tutor_id
                                                       where x.course_id = c.id) then 'DIRECT' else 'GROUP' end)
                 order by c.title)
               from courses c where c.id in (select course_id from taught)), '[]'::json) as courses
        from u left join user_profiles up on up.user_id = u.id`);
    if (!row) throw new NotFoundException('Tutor not found.');

    const p = row.profile;
    return {
      id: row.id,
      name: p?.displayName ?? personName(profileOf(row)),
      email: row.email,
      accountStatus: row.account_status,
      registeredAt: row.created_at,
      profile: p && {
        id: p.id,
        headline: p.headline,
        bio: p.bio,
        experienceYears: p.experienceYears,
        verificationStatus: p.verificationStatus,
        profileStatus: p.profileStatus,
      },
      courses: row.courses,
      performance: p ? toTutorPerformance(p.performance) : null,
      verification: p?.verification ?? null,
    };
  }

  /** Everyone who can teach a course, however they were assigned, and whether a version is waiting for review. */
  async courseTutors(courseId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, versions: { select: { id: true } } },
    });
    if (!course) throw new NotFoundException('Course not found.');

    const [expertise, groups, subjects, pendingReviews] = await Promise.all([
      this.prisma.tutorSubjectExpertise.findMany({ where: { courseId }, select: { tutor: { select: { userId: true } } } }),
      this.prisma.groupInstructor.findMany({ where: { group: { courseId } }, select: { instructorId: true } }),
      this.prisma.groupSubject.findMany({ where: { courseId }, select: { instructorId: true } }),
      this.prisma.contentPublicationReview.count({
        where: { decision: PENDING_IN_DATABASE, contentType: 'VERSION', contentId: { in: course.versions.map((v) => v.id) } },
      }),
    ]);
    const direct = new Set(expertise.map((e) => e.tutor.userId));
    const candidates = [...new Set([...direct, ...groups.map((g) => g.instructorId), ...subjects.map((s) => s.instructorId)])].filter(
      (id): id is string => !!id,
    );
    // The same rule that grants access decides who is listed: an ended or archived group does not count.
    const current: string[] = [];
    for (const userId of candidates) {
      if ((await tutorCourseIds(this.prisma, userId, courseId)).length) current.push(userId);
    }
    const names = await this.names(current);
    return {
      tutors: current.map((userId) => ({ userId, name: names.get(userId) ?? 'Unnamed tutor', assignedThrough: direct.has(userId) ? 'DIRECT' : 'GROUP' })),
      pendingReviews,
    };
  }

  // ---------------------------------------------------------------------------
  // Enrolments
  // ---------------------------------------------------------------------------

  async enrolmentSummary() {
    const [
      totalEnrolments,
      activeEnrolments,
      pendingCourseEnrolments,
      completedEnrolments,
      withdrawnEnrolments,
      pendingAcademicEnrolments,
      transfersCount,
      enrolmentRequestsCount,
    ] = await Promise.all([
      this.prisma.studentCourseEnrolment.count(),
      this.prisma.studentCourseEnrolment.count({ where: { status: 'ACTIVE' } }),
      this.prisma.studentCourseEnrolment.count({ where: { status: 'PENDING' } }),
      this.prisma.studentCourseEnrolment.count({ where: { status: 'COMPLETED' } }),
      this.prisma.studentCourseEnrolment.count({ where: { status: 'DROPPED' } }),
      this.prisma.studentEnrolment.count({ where: { status: 'PENDING' } }),
      this.prisma.academicTransfer.count(),
      this.prisma.enrolmentRequest.count(),
    ]);

    return {
      totalEnrolments,
      activeEnrolments,
      pendingCourseEnrolments,
      completedEnrolments,
      withdrawnEnrolments,
      pendingAcademicEnrolments,
      transfersCount,
      enrolmentRequestsCount,
    };
  }

  async enrolments(query: EnrolmentListQueryDto) {
    const { page, limit, skip, take } = paging(query);
    const createdAt: Prisma.DateTimeFilter = {};
    if (query.fromDate) createdAt.gte = new Date(`${query.fromDate.slice(0, 10)}T00:00:00.000Z`);
    if (query.toDate) createdAt.lte = new Date(`${query.toDate.slice(0, 10)}T23:59:59.999Z`);
    const where: Prisma.StudentCourseEnrolmentWhereInput = {
      status: query.status,
      courseId: query.courseId,
      ...(query.fromDate || query.toDate ? { createdAt } : {}),
    };
    const search = query.search?.trim();
    if (search) {
      const [users, courses] = await Promise.all([
        this.prisma.user.findMany({ where: { AND: matching(search) }, select: { id: true }, take: 500 }),
        this.prisma.course.findMany({ where: { title: { contains: search, mode: 'insensitive' } }, select: { id: true } }),
      ]);
      where.OR = [{ studentId: { in: users.map((u) => u.id) } }, { courseId: { in: courses.map((c) => c.id) } }];
    }

    const [rows, total] = await Promise.all([
      this.prisma.studentCourseEnrolment.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.studentCourseEnrolment.count({ where }),
    ]);
    const studentIds = rows.map((r) => r.studentId);
    const [names, titles, progress] = await Promise.all([
      this.names(studentIds),
      this.titles(rows.map((r) => r.courseId)),
      this.prisma.studentCourseProgress.findMany({ where: { studentId: { in: studentIds } } }),
    ]);
    const best = progressByPair(progress);

    return {
      items: rows.map((r) => ({
        id: r.id,
        studentId: r.studentId,
        studentName: names.get(r.studentId) ?? null,
        courseId: r.courseId,
        courseTitle: titles.get(r.courseId) ?? '',
        status: r.status,
        source: r.enrolmentSource,
        enrolledAt: r.createdAt,
        endedAt: r.actualEndDate,
        ...progressView(best.get(pairKey(r.studentId, r.courseId)), r.status),
      })),
      total,
      page,
      limit,
    };
  }

  /** Every enrolment this student has had on the same course, and what was recorded about each. */
  async enrolmentHistory(enrolmentId: string) {
    const enrolment = await this.prisma.studentCourseEnrolment.findUnique({ where: { id: enrolmentId } });
    if (!enrolment) throw new NotFoundException('Enrolment not found.');
    const all = await this.prisma.studentCourseEnrolment.findMany({
      where: { studentId: enrolment.studentId, courseId: enrolment.courseId },
      orderBy: { createdAt: 'asc' },
    });
    const events = await this.prisma.authorizationAuditLog.findMany({
      where: { resourceType: 'STUDENT_COURSE_ENROLMENT', resourceId: { in: all.map((e) => e.id) } },
      orderBy: { createdAt: 'asc' },
    });
    const names = await this.names(events.map((e) => e.actorUserId).filter((id): id is string => !!id));

    return {
      enrolments: all.map((e) => ({ id: e.id, status: e.status, source: e.enrolmentSource, enrolledAt: e.createdAt, endedAt: e.actualEndDate })),
      events: events.map((e) => ({ id: e.id, action: e.action, actorName: (e.actorUserId && names.get(e.actorUserId)) || null, at: e.createdAt })),
    };
  }

  async enrolmentTransfers(query: PageQueryDto) {
    const { page, limit, skip, take } = paging(query);
    const [rows, total] = await Promise.all([
      this.prisma.academicTransfer.findMany({
        include: { studentEnrolment: { select: { studentId: true, institutionId: true, enrolmentNumber: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      this.prisma.academicTransfer.count(),
    ]);
    const classIds = [...new Set(rows.flatMap((r) => [r.fromClassId, r.toClassId]).filter((id): id is string => !!id))];
    const actorIds = rows.map((r) => r.approvedBy).filter((id): id is string => !!id);
    const studentIds = rows.map((r) => r.studentEnrolment.studentId);
    const [names, classes] = await Promise.all([
      this.names([...studentIds, ...actorIds]),
      classIds.length
        ? this.prisma.academicClass.findMany({ where: { id: { in: classIds } }, select: { id: true, className: true, classCode: true } })
        : Promise.resolve([]),
    ]);
    const classMap = new Map(classes.map((c) => [c.id, `${c.className} (${c.classCode})`]));

    return {
      items: rows.map((r) => ({
        id: r.id,
        studentEnrolmentId: r.studentEnrolmentId,
        studentId: r.studentEnrolment.studentId,
        studentName: names.get(r.studentEnrolment.studentId) ?? null,
        enrolmentNumber: r.studentEnrolment.enrolmentNumber,
        fromClassName: r.fromClassId ? (classMap.get(r.fromClassId) ?? 'Previous class') : 'Initial assignment',
        toClassName: classMap.get(r.toClassId) ?? 'Destination class',
        transferDate: r.transferDate,
        transferReason: r.transferReason,
        approvedByName: r.approvedBy ? (names.get(r.approvedBy) ?? null) : null,
        createdAt: r.createdAt,
      })),
      total,
      page,
      limit,
    };
  }

  async enrolmentRequests(query: PageQueryDto) {
    const { page, limit, skip, take } = paging(query);
    const [rows, total] = await Promise.all([
      this.prisma.enrolmentRequest.findMany({ orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.enrolmentRequest.count(),
    ]);
    const courseIds = rows.map((r) => r.requestedCourseId).filter((id): id is string => !!id);
    const actorIds = rows.map((r) => r.reviewedBy).filter((id): id is string => !!id);
    const [names, titles] = await Promise.all([
      this.names([...rows.map((r) => r.studentId), ...actorIds]),
      courseIds.length ? this.titles(courseIds) : Promise.resolve(new Map<string, string>()),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        studentId: r.studentId,
        studentName: names.get(r.studentId) ?? null,
        requestedCourseId: r.requestedCourseId,
        requestedCourseTitle: r.requestedCourseId ? (titles.get(r.requestedCourseId) ?? null) : null,
        status: r.status,
        reviewedByName: r.reviewedBy ? (names.get(r.reviewedBy) ?? null) : null,
        reviewedAt: r.reviewedAt,
        rejectionReason: r.rejectionReason,
        createdAt: r.createdAt,
      })),
      total,
      page,
      limit,
    };
  }

  // ---------------------------------------------------------------------------
  // Performance
  // ---------------------------------------------------------------------------

  /** Totals per course. Counts only: no individual marks, answers or unreleased results. */
  async performance() {
    const [courses, enrolments, progress, submissions, attempts] = await Promise.all([
      this.prisma.course.findMany({ orderBy: { title: 'asc' }, select: { id: true, title: true, status: true } }),
      this.prisma.studentCourseEnrolment.findMany({
        where: { status: { in: ENROLLED_STATUSES } },
        select: { studentId: true, courseId: true, status: true },
      }),
      this.prisma.studentCourseProgress.findMany(),
      this.prisma.assignmentSubmission.findMany({
        select: { submissionStatus: true, assignment: { select: { courseId: true } }, evaluations: { select: { evaluationStatus: true } } },
      }),
      this.prisma.examinationAttempt.findMany({
        select: {
          studentId: true,
          attemptStatus: true,
          resultStatus: true,
          examination: { select: { courseId: true } },
          result: { select: { passStatus: true, publishedAt: true } },
        },
      }),
    ]);
    const best = progressByPair(progress);

    const items = courses.map((course) => {
      const students = new Map(enrolments.filter((e) => e.courseId === course.id).map((e) => [e.studentId, e.status]));
      const views = [...students].map(([studentId, status]) => progressView(best.get(pairKey(studentId, course.id)), status));
      const work = submissions.filter((s) => s.assignment.courseId === course.id).map(submissionState);
      const sat = attempts.filter((a) => a.examination.courseId === course.id && a.attemptStatus !== 'IN_PROGRESS');
      const states = sat.map(examState);
      const released = sat.filter((a) => examState(a) === 'RELEASED');
      const completed = views.filter((v) => v.completionStatus === 'COMPLETED').length;
      return {
        courseId: course.id,
        title: course.title,
        status: course.status,
        enrolled: students.size,
        completed,
        completionRate: rate(completed, students.size),
        averageProgress: students.size ? Math.round((views.reduce((sum, v) => sum + v.progressPercentage, 0) / students.size) * 10) / 10 : null,
        assignments: {
          submitted: work.filter((s) => s !== 'NOT_SUBMITTED').length,
          awaitingEvaluation: work.filter((s) => s === 'AWAITING_EVALUATION').length,
          evaluatedNotReleased: work.filter((s) => s === 'EVALUATED_NOT_RELEASED').length,
          released: work.filter((s) => s === 'RELEASED').length,
        },
        examinations: {
          participants: new Set(sat.map((a) => a.studentId)).size,
          awaitingEvaluation: states.filter((s) => s === 'AWAITING_EVALUATION').length,
          evaluatedNotReleased: states.filter((s) => s === 'EVALUATED_NOT_RELEASED').length,
          released: released.length,
          passRate: rate(released.filter((a) => a.result?.passStatus === 'PASS').length, released.length),
        },
      };
    });
    return { items };
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private async names(ids: string[]) {
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, email: true, profile: { select: { displayName: true, firstName: true, lastName: true } } },
    });
    return new Map(users.map((u) => [u.id, personName(u.profile) ?? u.email]));
  }

  private async titles(ids: string[]) {
    const courses = await this.prisma.course.findMany({ where: { id: { in: [...new Set(ids)] } }, select: { id: true, title: true } });
    return new Map(courses.map((c) => [c.id, c.title]));
  }
}
