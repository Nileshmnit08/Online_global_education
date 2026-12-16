import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { tutorCourseIds } from '../learning-content/tutor-course-access';
import type { TutorRosterQueryDto } from './dto/tutor-roster.dto';
import { dashboardSummary, rosterPage } from './tutor-overview.queries';

const ENROLLED_STATUSES = ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'];

/** Read-only views of a tutor's own courses and the students on them. The tutor is always the signed-in user. */
@Injectable()
export class TutorWorkspaceService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * What the tutor dashboard shows about assignments and students, totalled in the database: counts, the five oldest
   * submissions awaiting evaluation, the latest teaching activity and the newest enrolments. Two statements (the
   * course scope, then one aggregate) however many submissions there are.
   */
  async dashboardSummary(tutorUserId: string) {
    return dashboardSummary(this.prisma, tutorUserId, await tutorCourseIds(this.prisma, tutorUserId));
  }

  /** One page of the tutor's students, searched, filtered and ordered in the database (two statements). */
  async roster(tutorUserId: string, query: TutorRosterQueryDto) {
    return rosterPage(this.prisma, tutorUserId, await tutorCourseIds(this.prisma, tutorUserId), query);
  }

  async courses(tutorUserId: string) {
    const ids = await tutorCourseIds(this.prisma, tutorUserId);
    // A fixed number of queries however many courses the tutor has: this runs on every tutor page, against a
    // database that may be a network hop away, so one query per course (as it used to be) adds up quickly.
    const [courses, enrolments, versions] = await Promise.all([
      this.prisma.course.findMany({
        where: { id: { in: ids } },
        select: {
          id: true, title: true, status: true, updatedAt: true, estimatedDurationHours: true, description: true, difficultyLevel: true,
          subject: { select: { name: true } }, educationLevel: { select: { name: true } },
        },
        orderBy: { title: 'asc' },
      }),
      this.prisma.studentCourseEnrolment.findMany({
        where: { courseId: { in: ids }, status: { in: ENROLLED_STATUSES } },
        select: { courseId: true, studentId: true },
        distinct: ['courseId', 'studentId'],
      }),
      this.prisma.courseVersion.findMany({
        where: { courseId: { in: ids } },
        select: { id: true, courseId: true, status: true },
        orderBy: { versionNumber: 'desc' },
      }),
    ]);
    // Lessons shown: the published version, or for a course not yet published its newest version.
    // Content completion is judged on the version the tutor is working on: the newest one that is not archived.
    const shown = new Map<string, string | undefined>();
    const working = new Map<string, { id: string; status: string } | undefined>();
    for (const id of ids) {
      const own = versions.filter((v) => v.courseId === id);
      shown.set(id, (own.find((v) => v.status === 'PUBLISHED') ?? own[0])?.id);
      working.set(id, own.find((v) => v.status !== 'ARCHIVED'));
    }
    const versionIds = [...new Set([...shown.values(), ...[...working.values()].map((v) => v?.id)].filter((v): v is string => !!v))];
    const [lessons, moduleCounts] = versionIds.length
      ? await Promise.all([
          this.prisma.courseLesson.findMany({
            where: { module: { courseVersionId: { in: versionIds } } },
            select: { module: { select: { courseVersionId: true } }, _count: { select: { contentBlocks: true, resourceLinks: true } } },
          }),
          this.prisma.courseModule.groupBy({ by: ['courseVersionId'], where: { courseVersionId: { in: versionIds } }, _count: { _all: true } }),
        ])
      : [[], []];
    const perVersion = new Map<string, { lessons: number; withContent: number; modules: number }>();
    const stats = (versionId: string) => {
      let s = perVersion.get(versionId);
      if (!s) perVersion.set(versionId, (s = { lessons: 0, withContent: 0, modules: 0 }));
      return s;
    };
    for (const l of lessons) {
      if (!l.module.courseVersionId) continue;
      const s = stats(l.module.courseVersionId);
      s.lessons += 1;
      if (l._count.contentBlocks > 0 || l._count.resourceLinks > 0) s.withContent += 1;
    }
    for (const m of moduleCounts) if (m.courseVersionId) stats(m.courseVersionId).modules = m._count._all;
    const enrolledBy = new Map<string, number>();
    for (const e of enrolments) enrolledBy.set(e.courseId, (enrolledBy.get(e.courseId) ?? 0) + 1);
    return courses.map((c) => {
      const w = working.get(c.id);
      const ws = w ? stats(w.id) : null;
      const shownId = shown.get(c.id);
      return {
        courseId: c.id,
        // What a course card needs, so no page has to fetch each course separately.
        subjectName: c.subject?.name ?? null,
        educationLevelName: c.educationLevel?.name ?? null,
        difficultyLevel: c.difficultyLevel,
        shortDescription: c.description,
        moduleCount: ws?.modules ?? 0,
        workingVersionStatus: w?.status ?? null,
        contentLessons: ws?.lessons ?? 0,
        lessonsWithContent: ws?.withContent ?? 0,
        title: c.title,
        status: c.status,
        updatedAt: c.updatedAt,
        enrolledCount: enrolledBy.get(c.id) ?? 0,
        lessonCount: shownId ? stats(shownId).lessons : 0,
        estimatedDurationHours: Number(c.estimatedDurationHours),
      };
    });
  }
  /**
   * One row per student and course. Deliberately no email, phone or other profile data: the name, when they
   * enrolled and how far they are on this tutor's course.
   */
  async students(tutorUserId: string) {
    const ids = await tutorCourseIds(this.prisma, tutorUserId);
    const [enrolments, courses, versions] = await Promise.all([
      this.prisma.studentCourseEnrolment.findMany({
        where: { courseId: { in: ids }, status: { in: ENROLLED_STATUSES } },
        select: { studentId: true, courseId: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.course.findMany({ where: { id: { in: ids } }, select: { id: true, title: true } }),
      this.prisma.courseVersion.findMany({
        where: { courseId: { in: ids }, status: 'PUBLISHED' },
        orderBy: { versionNumber: 'desc' },
      }),
    ]);
    const studentIds = [...new Set(enrolments.map((e) => e.studentId))];

    // Required lessons of each course's current published version.
    // One read for all the courses (it was one per course), grouped by version afterwards.
    const currentVersion = new Map(ids.flatMap((courseId) => { const v = versions.find((x) => x.courseId === courseId); return v ? [[courseId, v.id] as [string, string]] : []; }));
    const lessonRows = currentVersion.size === 0 ? [] : await this.prisma.courseLesson.findMany({
      where: { isMandatory: true, module: { courseVersionId: { in: [...currentVersion.values()] } } },
      select: { id: true, module: { select: { courseVersionId: true } } },
    });
    const lessonsOfVersion = new Map<string, string[]>();
    for (const l of lessonRows) {
      const version = l.module.courseVersionId;
      if (version) (lessonsOfVersion.get(version) ?? lessonsOfVersion.set(version, []).get(version)!).push(l.id);
    }
    const required = new Map<string, string[]>(ids.map((courseId) => [courseId, lessonsOfVersion.get(currentVersion.get(courseId) ?? '') ?? []]));
    const [profiles, progress] = await Promise.all([
      this.prisma.userProfile.findMany({ where: { userId: { in: studentIds } } }),
      this.prisma.studentLessonProgress.findMany({
        where: { studentId: { in: studentIds }, lessonId: { in: [...required.values()].flat() } },
        select: { studentId: true, lessonId: true, lessonStatus: true },
      }),
    ]);
    const nameOf = new Map(profiles.map((p) => [p.userId, [p.firstName, p.lastName].filter(Boolean).join(' ').trim()]));
    const titleOf = new Map(courses.map((c) => [c.id, c.title]));
    const byStudent = new Map<string, Map<string, string>>();
    for (const p of progress) {
      if (!byStudent.has(p.studentId)) byStudent.set(p.studentId, new Map());
      byStudent.get(p.studentId)!.set(p.lessonId, p.lessonStatus);
    }

    const seen = new Set<string>();
    return enrolments
      .filter((e) => !seen.has(`${e.studentId}:${e.courseId}`) && seen.add(`${e.studentId}:${e.courseId}`))
      .map((e) => {
        const lessons = required.get(e.courseId) ?? [];
        const states = lessons.map((id) => byStudent.get(e.studentId)?.get(id));
        const completed = states.filter((s) => s === 'COMPLETED').length;
        const started = states.some((s) => s !== undefined && s !== 'NOT_STARTED');
        return {
          studentId: e.studentId,
          name: nameOf.get(e.studentId) || null,
          courseId: e.courseId,
          courseTitle: titleOf.get(e.courseId) ?? '',
          enrolledAt: e.createdAt,
          completedLessons: completed,
          totalLessons: lessons.length,
          completionStatus:
            lessons.length > 0 && completed === lessons.length ? 'COMPLETED' : started ? 'IN_PROGRESS' : 'NOT_STARTED',
        };
      });
  }
}
