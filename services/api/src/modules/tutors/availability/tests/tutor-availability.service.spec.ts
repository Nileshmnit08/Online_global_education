import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { InMemoryTutorsRepository } from '../../tests/in-memory-tutors.repository';
import { TutorAvailabilityService } from '../tutor-availability.service';
import { InMemoryTutorAvailabilityRepository } from './in-memory-tutor-availability.repository';

describe('EDU-026: TutorAvailabilityService Calculation, DST & Security Tests', () => {
  let service: TutorAvailabilityService;
  let tutorsRepo: InMemoryTutorsRepository;
  const approvedTutorUser = '11111111-1111-1111-1111-111111111111';
  const draftTutorUser = '22222222-2222-2222-2222-222222222222';
  const adminUser = '33333333-3333-3333-3333-333333333333';

  beforeEach(async () => {
    tutorsRepo = new InMemoryTutorsRepository();
    const availRepo = new InMemoryTutorAvailabilityRepository();
    service = new TutorAvailabilityService(availRepo, tutorsRepo);

    await tutorsRepo.upsertProfile(approvedTutorUser, {
      verificationStatus: 'APPROVED',
      professionalDisplayName: 'Dr. Sarah',
    });
    await tutorsRepo.upsertProfile(draftTutorUser, {
      verificationStatus: 'DRAFT',
      professionalDisplayName: 'Draft Tutor',
    });
  });

  it('blocks unapproved tutors, rejects invalid timezones & overlapping windows, and preserves DST local hours', async () => {
    await expect(
      service.createRule(draftTutorUser, {
        ruleName: 'Blocked',
        effectiveFrom: '2026-03-01',
        timezone: 'UTC',
        windows: [{ weekday: 1, startTime: '09:00', endTime: '12:00' }],
      }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.createRule(approvedTutorUser, {
        ruleName: 'Bad TZ',
        effectiveFrom: '2026-03-01',
        timezone: 'Invalid/Zone',
        windows: [{ weekday: 1, startTime: '09:00', endTime: '12:00' }],
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createRule(approvedTutorUser, {
        ruleName: 'Overlap',
        effectiveFrom: '2026-03-01',
        timezone: 'America/New_York',
        windows: [
          { weekday: 1, startTime: '09:00', endTime: '12:00' },
          { weekday: 1, startTime: '11:00', endTime: '14:00' },
        ],
      }),
    ).rejects.toThrow(BadRequestException);

    // DST spring-forward in America/New_York is 2026-03-08 (Sunday).
    // Monday 2026-03-02 (EST, UTC-5) -> 09:00 local = 14:00Z
    // Monday 2026-03-09 (EDT, UTC-4) -> 09:00 local = 13:00Z
    await service.createRule(approvedTutorUser, {
      ruleName: 'NY Morning',
      effectiveFrom: '2026-03-01',
      effectiveUntil: '2026-03-15',
      timezone: 'America/New_York',
      windows: [{ weekday: 1, startTime: '09:00', endTime: '11:00' }],
    });

    const { slots } = await service.getCalculatedSlots(approvedTutorUser, {
      fromDate: '2026-03-01',
      toDate: '2026-03-10',
      viewerTimezone: 'America/New_York',
    });
    expect(slots).toHaveLength(2);
    expect(slots[0].startAtUtc).toBe('2026-03-02T14:00:00.000Z');
    expect(slots[1].startAtUtc).toBe('2026-03-09T13:00:00.000Z');
  });

  it('enforces blocked-period and approved-leave precedence and blocks self-approval of leave', async () => {
    await service.createRule(approvedTutorUser, {
      ruleName: 'IST Weekdays',
      effectiveFrom: '2026-12-01',
      effectiveUntil: '2026-12-31',
      timezone: 'Asia/Kolkata',
      windows: [{ weekday: 4, startTime: '10:00', endTime: '14:00' }], // Thursday
    });

    // Block Thursday 2026-12-10
    await service.addException(approvedTutorUser, {
      exceptionType: 'BLOCKED_TIME',
      startAt: '2026-12-10T00:00:00Z',
      endAt: '2026-12-10T23:59:59Z',
      timezone: 'Asia/Kolkata',
      reason: 'Appointment',
    });

    // Leave for Thursday 2026-12-17
    const leave = await service.submitLeaveRequest(approvedTutorUser, {
      startDate: '2026-12-17',
      endDate: '2026-12-17',
      leaveReason: 'Family event',
    });

    // Tutor cannot approve own leave
    await expect(service.approveLeave(approvedTutorUser, leave.id, {})).rejects.toThrow(
      ForbiddenException,
    );

    // Pending leave does NOT block 2026-12-17 yet, while 2026-12-10 IS blocked
    const beforeApprove = await service.getCalculatedSlots(approvedTutorUser, {
      fromDate: '2026-12-10',
      toDate: '2026-12-18',
    });
    expect(beforeApprove.slots).toHaveLength(1);
    expect(beforeApprove.slots[0].startAtUtc.startsWith('2026-12-17')).toBe(true);

    // Admin approves leave -> 2026-12-17 becomes unavailable
    await service.approveLeave(adminUser, leave.id, { reviewNotes: 'Approved' });
    const afterApprove = await service.getCalculatedSlots(approvedTutorUser, {
      fromDate: '2026-12-10',
      toDate: '2026-12-18',
    });
    expect(afterApprove.slots).toHaveLength(0);
  });
});
