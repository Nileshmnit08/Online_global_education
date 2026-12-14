import { PrismaService } from '../../database/prisma.service';

/**
 * The one rule for which courses a tutor teaches: expertise naming the course (set by an administrator), an active
 * instructor assignment to a group for it, or a subject-instructor entry naming it. Editing rights, assessments,
 * student visibility and the tutor's course list all come from here. Give `onlyCourseId` to check a single course.
 */
export async function tutorCourseIds(prisma: PrismaService, userId: string, onlyCourseId?: string): Promise<string[]> {
  const profile = await prisma.tutorProfile.findUnique({ where: { userId } });
  if (!profile) return [];
  const course = onlyCourseId ?? { not: null };
  const today = new Date(new Date().toISOString().slice(0, 10));
  const liveGroup = { status: { not: 'ARCHIVED' } };
  const [expertise, groups, subjects] = await Promise.all([
    prisma.tutorSubjectExpertise.findMany({ where: { tutorId: profile.id, courseId: course }, select: { courseId: true } }),
    prisma.groupInstructor.findMany({
      where: {
        instructorId: userId,
        status: 'ACTIVE',
        assignedFrom: { lte: today },
        OR: [{ assignedTo: null }, { assignedTo: { gte: today } }],
        group: { ...liveGroup, courseId: course },
      },
      select: { group: { select: { courseId: true } } },
    }),
    prisma.groupSubject.findMany({
      where: { instructorId: userId, courseId: course, status: 'ACTIVE', group: liveGroup },
      select: { courseId: true },
    }),
  ]);
  const ids = [...expertise.map((e) => e.courseId), ...groups.map((g) => g.group.courseId), ...subjects.map((s) => s.courseId)];
  return [...new Set(ids.filter((id): id is string => !!id))];
}
