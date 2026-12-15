import { PrismaService } from '../../database/prisma.service';
import { tutorCourseIds } from '../learning-content/tutor-course-access';

/** Enrolment states that let a student take part in classes. */
export const ENROLLED = ['ACTIVE', 'IN_PROGRESS', 'ENROLLED'];

export interface Eligibility { refused: 'tutor' | 'student' | null; tutorUserId?: string }

/**
 * Whether a tutor and a student may meet on a course today, and if not, which side rules it out.
 * Booking, joining and reminding all ask this, so they stop when the relationship behind a class ends.
 */
export async function classEligibility(prisma: PrismaService, tutorId: string, studentId: string, courseId: string): Promise<Eligibility> {
  const active = async (id: string) => (await prisma.user.findUnique({ where: { id }, select: { accountStatus: true } }))?.accountStatus === 'ACTIVE';
  const tutor = await prisma.tutorProfile.findUnique({ where: { id: tutorId }, select: { userId: true, verificationStatus: true } });
  if (!tutor || tutor.verificationStatus !== 'APPROVED' || tutor.userId === studentId || !(await active(tutor.userId)) || !(await tutorCourseIds(prisma, tutor.userId, courseId)).length) {
    return { refused: 'tutor' };
  }
  const enrolled = await prisma.studentCourseEnrolment.findFirst({
    where: { studentId, courseId, status: { in: ENROLLED } }, select: { id: true },
  });
  if (!enrolled || !(await active(studentId))) return { refused: 'student' };
  return { refused: null, tutorUserId: tutor.userId };
}
