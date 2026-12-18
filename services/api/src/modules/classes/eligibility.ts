import { PrismaService } from '../../database/prisma.service';
import { tutorCourseIds } from '../learning-content/tutor-course-access';

/** Enrolment states that let a student take part in classes. */
export const ENROLLED = ['ACTIVE', 'IN_PROGRESS', 'ENROLLED'];

export interface Eligibility { refused: 'tutor' | 'student' | null; tutorUserId?: string }

/**
 * Whether a tutor and a student may meet on a course today, and if not, which side rules it out.
 * Booking, joining and reminding all ask this, so they stop when the relationship behind a class ends.
 */
const isActive = async (prisma: PrismaService, id: string) =>
  (await prisma.user.findUnique({ where: { id }, select: { accountStatus: true } }))?.accountStatus === 'ACTIVE';

/** The tutor's side only: approved, active and still teaching the course. Returns the tutor's user id, or null. */
export async function tutorEligibility(prisma: PrismaService, tutorId: string, courseId: string): Promise<string | null> {
  const tutor = await prisma.tutorProfile.findUnique({ where: { id: tutorId }, select: { userId: true, verificationStatus: true } });
  if (!tutor || tutor.verificationStatus !== 'APPROVED' || !(await isActive(prisma, tutor.userId)) || !(await tutorCourseIds(prisma, tutor.userId, courseId)).length) {
    return null;
  }
  return tutor.userId;
}

export async function classEligibility(prisma: PrismaService, tutorId: string, studentId: string, courseId: string): Promise<Eligibility> {
  const active = (id: string) => isActive(prisma, id);
  const tutorUserId = await tutorEligibility(prisma, tutorId, courseId);
  if (!tutorUserId || tutorUserId === studentId) {
    return { refused: 'tutor' };
  }
  const tutor = { userId: tutorUserId };
  const enrolled = await prisma.studentCourseEnrolment.findFirst({
    where: { studentId, courseId, status: { in: ENROLLED } }, select: { id: true },
  });
  if (!enrolled || !(await active(studentId))) return { refused: 'student' };
  return { refused: null, tutorUserId: tutor.userId };
}
