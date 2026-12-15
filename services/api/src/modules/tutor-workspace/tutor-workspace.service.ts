import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { tutorCourseIds } from '../learning-content/tutor-course-access';

const ENROLLED_STATUSES = ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'];

/** Read-only views of a tutor's own courses and the students on them. The tutor is always the signed-in user. */
@Injectable()
export class TutorWorkspaceService {
  constructor(private readonly prisma: PrismaService) {}

  async courses(tutorUserId: string) {
    const ids = await tutorCourseIds(this.prisma, tutorUserId);
    const [courses, enrolments, versions] = await Promise.all([
      this.prisma.course.findMany({
        where: { id: { in: ids } },
        select: { id: true, title: true, status: true, updatedAt: true, estimatedDurationHours: true, subjectId: true },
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
    // Lessons of the published version; for a course not yet published, of its newest version.
    const shown = new Map(
      ids.map((id) => {
        const own = versions.filter((v) => v.courseId === id);
        return [id, (own.find((v) => v.status === 'PUBLISHED') ?? own[0])?.id];
      }),
    );
    const lessonCounts = new Map(
      await Promise.all(
        [...shown].map(
          async ([courseId, versionId]) =>
            [courseId, versionId ? await this.prisma.courseLesson.count({ where: { module: { courseVersionId: versionId } } }) : 0] as const,
        ),
      ),
    );
    // Content completion is judged on the version the tutor is working on: the newest one that is not archived.
    const working = new Map(ids.map((id) => [id, versions.find((v) => v.courseId === id && v.status !== 'ARCHIVED')]));
    const progress = new Map(
      await Promise.all(
        [...working].map(async ([courseId, v]) => {
          if (!v) return [courseId, { modules: 0, lessons: 0, withContent: 0, status: null as string | null }] as const;
          const where = { module: { courseVersionId: v.id } };
          const [modules, lessons, withContent] = await Promise.all([
            this.prisma.courseModule.count({ where: { courseVersionId: v.id } }),
            this.prisma.courseLesson.count({ where }),
            this.prisma.courseLesson.count({ where: { ...where, OR: [{ contentBlocks: { some: {} } }, { resourceLinks: { some: {} } }] } }),
          ]);
          return [courseId, { modules, lessons, withContent, status: v.status as string | null }] as const;
        }),
      ),
    );
    const subjects = new Map(
      (await this.prisma.subject.findMany({ where: { id: { in: courses.map((c) => c.subjectId).filter((s): s is string => !!s) } }, select: { id: true, name: true } })).map((s) => [s.id, s.name]),
    );
    return courses.map((c) => ({
      courseId: c.id,
      subjectName: (c.subjectId && subjects.get(c.subjectId)) || null,
      moduleCount: progress.get(c.id)?.modules ?? 0,
      workingVersionStatus: progress.get(c.id)?.status ?? null,
      contentLessons: progress.get(c.id)?.lessons ?? 0,
      lessonsWithContent: progress.get(c.id)?.withContent ?? 0,
      title: c.title,
      status: c.status,
      updatedAt: c.updatedAt,
      enrolledCount: enrolments.filter((e) => e.courseId === c.id).length,
      lessonCount: lessonCounts.get(c.id) ?? 0,
      estimatedDurationHours: Number(c.estimatedDurationHours),
    }));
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
    const required = new Map<string, string[]>();
    await Promise.all(
      ids.map(async (courseId) => {
        const version = versions.find((v) => v.courseId === courseId);
        const lessons = version
          ? await this.prisma.courseLesson.findMany({
              where: { isMandatory: true, module: { courseVersionId: version.id } },
              select: { id: true },
            })
          : [];
        required.set(courseId, lessons.map((l) => l.id));
      }),
    );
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
