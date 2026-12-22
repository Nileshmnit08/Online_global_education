// EDU-ADMIN-USERS-002: administrator decisions on tutor applications and the paged review list.
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { InMemoryGroupsRepository } from '../../academic/groups/tests/in-memory-groups.repository';
import { InMemoryAcademicRepository } from '../../academic/tests/in-memory-academic.repository';
import { InMemoryEnrolmentRepository } from '../../enrolments/tests/in-memory-enrolment.repository';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import { MockEmailNotificationAdapter, MockPushAdapter } from '../../notifications/adapters/mock-notification-providers';
import { NotificationsService } from '../../notifications/notifications.service';
import { InMemoryNotificationsRepository } from '../../notifications/tests/in-memory-notifications.repository';
import { TutorVerificationStatus } from '../interfaces/tutors.interfaces';
import { TutorsService } from '../tutors.service';
import { InMemoryTutorsRepository } from './in-memory-tutors.repository';

const admin = '33333333-3333-3333-3333-333333333333';
const userId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('Tutor application decisions', () => {
  let repo: InMemoryTutorsRepository;
  let service: TutorsService;

  const tutorIn = async (n: number, status: TutorVerificationStatus, extra: Record<string, unknown> = {}) =>
    (await repo.upsertProfile(userId(n), { verificationStatus: status, professionalDisplayName: `Tutor ${n}`, headline: `Headline ${n}`, ...extra })).id;
  const statusOf = async (id: string) => (await repo.findProfileById(id))!.verificationStatus;

  beforeEach(() => {
    repo = new InMemoryTutorsRepository();
    service = new TutorsService(
      repo,
      new InMemoryAcademicRepository(),
      new NotificationsService(
        new InMemoryNotificationsRepository(),
        new MockPushAdapter(),
        new MockEmailNotificationAdapter(),
        new InMemoryIdentityRepository(),
        new InMemoryEnrolmentRepository(),
        new InMemoryGroupsRepository(),
      ),
    );
  });

  describe('approve', () => {
    it.each(['SUBMITTED', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED'] as const)('approves from %s and records one review in the same step', async (from) => {
      const id = await tutorIn(1, from);
      const result = await service.approveTutor(admin, id, { reviewNotes: '  Credentials verified  ' });
      expect(result).toMatchObject({ tutorId: id, verificationStatus: 'APPROVED' });
      expect(await statusOf(id)).toBe('APPROVED');
      const history = await repo.listVerificationReviews(id);
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({ reviewerUserId: admin, reviewStatus: 'APPROVED', reviewNotes: 'Credentials verified' });
    });

    it.each(['DRAFT', 'APPROVED', 'REJECTED', 'SUSPENDED'] as const)('refuses to approve from %s and changes nothing', async (from) => {
      const id = await tutorIn(2, from);
      await expect(service.approveTutor(admin, id, {})).rejects.toThrow(ConflictException);
      expect(await statusOf(id)).toBe(from);
      expect(await repo.listVerificationReviews(id)).toHaveLength(0);
    });

    it('lets only one of two identical requests succeed', async () => {
      const id = await tutorIn(3, 'SUBMITTED');
      const results = await Promise.allSettled([service.approveTutor(admin, id, {}), service.approveTutor(admin, id, {})]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
      expect(await repo.listVerificationReviews(id)).toHaveLength(1);
    });

    it('never lets a tutor approve their own application', async () => {
      const id = await tutorIn(4, 'SUBMITTED');
      await expect(service.approveTutor(userId(4), id, {})).rejects.toThrow(ForbiddenException);
      expect(await statusOf(id)).toBe('SUBMITTED');
    });

    it('explains a refusal in plain words, without the raw status code', async () => {
      const id = await tutorIn(5, 'REJECTED');
      await expect(service.approveTutor(admin, id, {})).rejects.toThrow(/is rejected, so that decision cannot be made/);
    });
  });

  describe('reject', () => {
    it.each([undefined, '', '   ', 'no'])('requires a reason (%p)', async (reason) => {
      const id = await tutorIn(6, 'SUBMITTED');
      await expect(service.rejectTutor(admin, id, { reviewNotes: reason })).rejects.toThrow(BadRequestException);
      expect(await statusOf(id)).toBe('SUBMITTED');
      expect(await repo.listVerificationReviews(id)).toHaveLength(0);
    });

    it('stores the reason and the message for the tutor separately', async () => {
      const id = await tutorIn(7, 'UNDER_REVIEW');
      await service.rejectTutor(admin, id, { reviewNotes: ' Certificates unreadable ', additionalInformationRequested: 'Upload clearer scans' });
      expect(await statusOf(id)).toBe('REJECTED');
      expect((await repo.listVerificationReviews(id))[0]).toMatchObject({
        reviewStatus: 'REJECTED',
        reviewNotes: 'Certificates unreadable',
        additionalInformationRequested: 'Upload clearer scans',
      });
    });

    it.each(['DRAFT', 'APPROVED', 'SUSPENDED'] as const)('refuses to reject from %s', async (from) => {
      const id = await tutorIn(8, from);
      await expect(service.rejectTutor(admin, id, { reviewNotes: 'A valid reason' })).rejects.toThrow(ConflictException);
      expect(await statusOf(id)).toBe(from);
    });
  });

  describe('suspend', () => {
    it('requires a reason', async () => {
      const id = await tutorIn(9, 'APPROVED');
      await expect(service.suspendTutor(admin, id, {})).rejects.toThrow(BadRequestException);
      expect(await statusOf(id)).toBe('APPROVED');
    });

    it('suspends an approved tutor and records the reason', async () => {
      const id = await tutorIn(10, 'APPROVED');
      await service.suspendTutor(admin, id, { reviewNotes: 'Policy breach confirmed' });
      expect(await statusOf(id)).toBe('SUSPENDED');
      expect((await repo.listVerificationReviews(id))[0]).toMatchObject({ reviewStatus: 'SUSPENDED', reviewNotes: 'Policy breach confirmed' });
    });

    it.each(['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'REJECTED', 'SUSPENDED'] as const)('refuses to suspend from %s', async (from) => {
      const id = await tutorIn(11, from);
      await expect(service.suspendTutor(admin, id, { reviewNotes: 'A valid reason' })).rejects.toThrow(ConflictException);
      expect(await statusOf(id)).toBe(from);
    });
  });

  describe('request information', () => {
    it('moves a pending application and refuses an approved one', async () => {
      const pending = await tutorIn(12, 'SUBMITTED');
      await service.requestAdditionalInformation(admin, pending, { additionalInformationRequested: 'Add your licence' });
      expect(await statusOf(pending)).toBe('ADDITIONAL_INFORMATION_REQUIRED');
      const approved = await tutorIn(13, 'APPROVED');
      await expect(service.requestAdditionalInformation(admin, approved, {})).rejects.toThrow(ConflictException);
    });
  });

  describe('review list', () => {
    const seed = async () => {
      const statuses: TutorVerificationStatus[] = ['SUBMITTED', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'SUSPENDED', 'DRAFT'];
      for (const [i, s] of statuses.entries()) await tutorIn(100 + i, s);
    };

    it('pages the results and reports the total', async () => {
      await seed();
      const first = await service.listAdminApplications({ limit: 3, offset: 0 });
      expect(first.applications).toHaveLength(3);
      expect(first).toMatchObject({ total: 7, limit: 3, offset: 0 });
      const last = await service.listAdminApplications({ limit: 3, offset: 6 });
      expect(last.applications).toHaveLength(1);
      const ids = new Set([...first.applications, ...(await service.listAdminApplications({ limit: 3, offset: 3 })).applications, ...last.applications].map((a) => a.id));
      expect(ids.size).toBe(7);
    });

    it('filters by status and still reports the number in every status', async () => {
      await seed();
      const submitted = await service.listAdminApplications({ status: 'SUBMITTED' });
      expect(submitted.applications.map((a) => a.verificationStatus)).toEqual(['SUBMITTED', 'SUBMITTED']);
      expect(submitted.total).toBe(2);
      expect(submitted.counts).toEqual({ ALL: 7, DRAFT: 1, SUBMITTED: 2, UNDER_REVIEW: 1, ADDITIONAL_INFORMATION_REQUIRED: 0, APPROVED: 1, REJECTED: 1, SUSPENDED: 1 });
    });

    it('filters by every status the page offers', async () => {
      await seed();
      for (const [status, expected] of [['SUBMITTED', 2], ['UNDER_REVIEW', 1], ['APPROVED', 1], ['REJECTED', 1], ['SUSPENDED', 1]] as const) {
        const page = await service.listAdminApplications({ status });
        expect(page.total).toBe(expected);
        expect(page.applications.every((a) => a.verificationStatus === status)).toBe(true);
      }
    });

    it('searches by tutor name', async () => {
      await seed();
      const found = await service.listAdminApplications({ query: ' tutor 103 ' });
      expect(found.applications.map((a) => a.professionalDisplayName)).toEqual(['Tutor 103']);
      expect(found.total).toBe(1);
    });

    it('works out completeness from what the tutor has, not from the stored figure', async () => {
      const full = await tutorIn(200, 'SUBMITTED', { profileCompletionPercentage: 0 });
      await repo.setTutorCategories(full, ['SCHOOL_TEACHER']);
      const bare = await tutorIn(201, 'SUBMITTED', { profileCompletionPercentage: 99, headline: null });
      const { applications } = await service.listAdminApplications({});
      const percentage = (id: string) => applications.find((a) => a.id === id)!.profileCompletionPercentage;
      expect(percentage(full)).toBe(30); // name + headline (20) and a category (10)
      expect(percentage(bare)).toBe(0); // no headline, nothing else
    });

    it('lists only what the page needs', async () => {
      await tutorIn(300, 'SUBMITTED', { professionalBio: 'A long private biography' });
      const [row] = (await service.listAdminApplications({})).applications;
      expect(Object.keys(row).sort()).toEqual(
        ['headline', 'id', 'professionalDisplayName', 'profileCompletionPercentage', 'submittedAt', 'tutorEmail', 'updatedAt', 'userId', 'verificationStatus'],
      );
    });
  });
});
