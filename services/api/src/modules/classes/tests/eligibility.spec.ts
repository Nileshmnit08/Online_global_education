/**
 * EDU-TUTOR-E2E-003: live_classes.tutor_id is a tutor PROFILE id, while course access is decided by the tutor's
 * USER id. Group classes and group slots used to pass the profile id to tutorCourseIds, so no tutor could ever
 * create one. These tests pin the conversion and the self-booking refusal.
 */
import { classEligibility, tutorEligibility } from '../eligibility';
import { tutorCourseIds } from '../../learning-content/tutor-course-access';

jest.mock('../../learning-content/tutor-course-access', () => ({ tutorCourseIds: jest.fn() }));
const courseIds = tutorCourseIds as jest.MockedFunction<typeof tutorCourseIds>;

const prismaWith = (tutor: { userId: string; verificationStatus: string } | null, status: Record<string, string>, enrolled = true) => ({
  tutorProfile: { findUnique: jest.fn().mockResolvedValue(tutor) },
  user: { findUnique: jest.fn(({ where }: { where: { id: string } }) => Promise.resolve(status[where.id] ? { accountStatus: status[where.id] } : null)) },
  studentCourseEnrolment: { findFirst: jest.fn().mockResolvedValue(enrolled ? { id: 'e1' } : null) },
}) as never;

describe('class eligibility', () => {
  beforeEach(() => courseIds.mockReset());

  it('asks course access with the tutor’s user id, not the profile id', async () => {
    courseIds.mockResolvedValue(['course-1']);
    const prisma = prismaWith({ userId: 'tutor-user', verificationStatus: 'APPROVED' }, { 'tutor-user': 'ACTIVE' });
    await expect(tutorEligibility(prisma, 'tutor-profile', 'course-1')).resolves.toBe('tutor-user');
    expect(courseIds).toHaveBeenCalledWith(prisma, 'tutor-user', 'course-1');
  });

  it('refuses a tutor who is not approved, not active, or not teaching the course', async () => {
    courseIds.mockResolvedValue(['course-1']);
    await expect(tutorEligibility(prismaWith({ userId: 'u', verificationStatus: 'SUBMITTED' }, { u: 'ACTIVE' }), 'p', 'course-1')).resolves.toBeNull();
    await expect(tutorEligibility(prismaWith({ userId: 'u', verificationStatus: 'APPROVED' }, { u: 'SUSPENDED' }), 'p', 'course-1')).resolves.toBeNull();
    await expect(tutorEligibility(prismaWith(null, {}), 'p', 'course-1')).resolves.toBeNull();
    courseIds.mockResolvedValue([]);
    await expect(tutorEligibility(prismaWith({ userId: 'u', verificationStatus: 'APPROVED' }, { u: 'ACTIVE' }), 'p', 'course-1')).resolves.toBeNull();
  });

  it('refuses a tutor booking a class with themself', async () => {
    courseIds.mockResolvedValue(['course-1']);
    const prisma = prismaWith({ userId: 'same', verificationStatus: 'APPROVED' }, { same: 'ACTIVE' });
    await expect(classEligibility(prisma, 'p', 'same', 'course-1')).resolves.toEqual({ refused: 'tutor' });
  });

  it('refuses a student who is not enrolled or not active, and otherwise allows the meeting', async () => {
    courseIds.mockResolvedValue(['course-1']);
    const tutor = { userId: 't', verificationStatus: 'APPROVED' };
    await expect(classEligibility(prismaWith(tutor, { t: 'ACTIVE', s: 'ACTIVE' }, false), 'p', 's', 'course-1')).resolves.toEqual({ refused: 'student' });
    await expect(classEligibility(prismaWith(tutor, { t: 'ACTIVE', s: 'SUSPENDED' }), 'p', 's', 'course-1')).resolves.toEqual({ refused: 'student' });
    await expect(classEligibility(prismaWith(tutor, { t: 'ACTIVE', s: 'ACTIVE' }), 'p', 's', 'course-1')).resolves.toEqual({ refused: null, tutorUserId: 't' });
  });
});
