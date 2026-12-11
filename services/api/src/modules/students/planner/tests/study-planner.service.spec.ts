import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { InMemoryEnrolmentRepository } from '../../../enrolments/tests/in-memory-enrolment.repository';
import { StudyPlannerService } from '../study-planner.service';
import { InMemoryStudyPlannerRepository } from './in-memory-study-planner.repository';

describe('EDU-022: StudyPlannerService Unit & Integrity Tests', () => {
  let service: StudyPlannerService;
  let plannerRepo: InMemoryStudyPlannerRepository;
  let enrolmentRepo: InMemoryEnrolmentRepository;
  const studentA = '11111111-1111-1111-1111-111111111111';
  const studentB = '22222222-2222-2222-2222-222222222222';

  beforeEach(() => {
    plannerRepo = new InMemoryStudyPlannerRepository();
    enrolmentRepo = new InMemoryEnrolmentRepository();
    service = new StudyPlannerService(plannerRepo, enrolmentRepo);
  });

  it('supports study planner without active enrolment and rejects invalid academicContextId', async () => {
    const start = new Date('2026-12-10T10:00:00Z');
    const end = new Date('2026-12-10T11:00:00Z');

    const activity = await service.createStudyActivity(studentA, {
      title: 'Revise Rumen Structure',
      activityType: 'REVISION',
      priority: 'HIGH',
      scheduledStartAt: start.toISOString(),
      scheduledEndAt: end.toISOString(),
      timezone: 'Asia/Kolkata',
    });
    expect(activity.activityStatus).toBe('PLANNED');

    // Invalid/foreign academic context rejected
    await expect(
      service.createStudyActivity(studentA, {
        title: 'Bad Context',
        activityType: 'SELF_STUDY',
        academicContextId: '99999999-9999-9999-9999-999999999999',
        scheduledStartAt: start.toISOString(),
        scheduledEndAt: end.toISOString(),
      }),
    ).rejects.toThrow(ForbiddenException);

    // Student B cannot complete Student A's activity
    await expect(service.completeStudyActivity(studentB, activity.id)).rejects.toThrow(
      ForbiddenException,
    );

    const completed = await service.completeStudyActivity(studentA, activity.id);
    expect(completed.activityStatus).toBe('COMPLETED');
    expect(completed.completedAt).toBeInstanceOf(Date);
  });

  it('prevents skipped activities from being completed and prevents overlapping timer/manual sessions', async () => {
    const start = new Date('2026-12-10T12:00:00Z');
    const end = new Date('2026-12-10T13:00:00Z');
    const act = await service.createStudyActivity(studentA, {
      title: 'Algebra Practice',
      activityType: 'PRACTICE',
      scheduledStartAt: start.toISOString(),
      scheduledEndAt: end.toISOString(),
    });
    const skipped = await service.skipStudyActivity(studentA, act.id);
    expect(skipped.activityStatus).toBe('SKIPPED');
    await expect(service.completeStudyActivity(studentA, act.id)).rejects.toThrow(
      BadRequestException,
    );

    // Start timer session
    const session = await service.startStudySession(studentA, { studyActivityId: act.id });
    // Second concurrent timer rejected
    await expect(service.startStudySession(studentA, {})).rejects.toThrow(ConflictException);

    const stopped = await service.stopStudySession(studentA, session.id, {
      activeDurationSeconds: 0,
    });
    expect(stopped.sessionStatus).toBe('COMPLETED');

    // Manual session overlapping timer window rejected
    await expect(
      service.recordManualStudySession(studentA, {
        startedAt: new Date(session.startedAt.getTime() - 60000).toISOString(),
        endedAt: new Date(session.startedAt.getTime() + 60000).toISOString(),
      }),
    ).rejects.toThrow(ConflictException);

    // Non-overlapping manual session succeeds
    const manual = await service.recordManualStudySession(studentA, {
      startedAt: '2026-12-09T08:00:00Z',
      endedAt: '2026-12-09T09:00:00Z',
      notes: 'Offline textbook reading',
    });
    expect(manual.sessionSource).toBe('MANUAL');
    expect(manual.durationSeconds).toBe(3600);

    const summary = await service.getStudySummary(studentA);
    expect(summary.studyTime.manualDurationSeconds).toBe(3600);
    expect(summary.activities.skipped).toBe(1);
  });

  it('tracks personal learning goals and prevents silent completion of expired goals', async () => {
    const goal = await service.createLearningGoal(studentA, {
      goalType: 'STUDY_DURATION',
      title: 'Study Mathematics 5 hours',
      targetValue: 5,
      measurementUnit: 'HOURS',
      startDate: '2026-12-01',
      targetDate: '2026-12-15',
    });

    const updated = await service.updateLearningGoal(studentA, goal.id, { currentValue: 5 });
    expect(updated.goalStatus).toBe('COMPLETED');

    const expiredGoal = await plannerRepo.createGoal({
      studentId: studentA,
      academicContextId: null,
      courseId: null,
      subjectId: null,
      goalType: 'CUSTOM',
      title: 'Expired Goal',
      description: null,
      targetValue: 10,
      currentValue: 2,
      measurementUnit: 'TOPICS',
      startDate: new Date('2026-11-01'),
      targetDate: new Date('2026-11-10'),
      goalStatus: 'EXPIRED',
      completionSource: 'MANUAL',
    });
    await expect(
      service.updateLearningGoal(studentA, expiredGoal.id, { goalStatus: 'COMPLETED' }),
    ).rejects.toThrow(BadRequestException);
  });
});
