import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { PrivateObjectStorageAdapter } from '../../learning-content/storage/private-object-storage.adapter';
import { InMemoryLearningContentRepository } from '../../learning-content/tests/in-memory-learning-content.repository';
import { DefaultVideoProviderAdapter } from '../adapters/default-video-provider.adapter';
import { LearningDeliveryService } from '../learning-delivery.service';
import { InMemoryLearningDeliveryRepository } from './in-memory-learning-delivery.repository';

describe('EDU-032: LearningDeliveryService Unit Tests', () => {
  let contentRepo: InMemoryLearningContentRepository;
  let deliveryRepo: InMemoryLearningDeliveryRepository;
  let service: LearningDeliveryService;

  const student: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['STUDENT'],
    email: 'student@edu.test',
    mobileNumber: null,
  };
  const outsiderStudent: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['STUDENT'],
    email: 'outsider@edu.test',
    mobileNumber: null,
  };
  const parentUser: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['PARENT'],
    email: 'parent@edu.test',
    mobileNumber: null,
  };
  const tutorUser: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['TUTOR'],
    email: 'tutor@edu.test',
    mobileNumber: null,
  };

  let courseId: string;
  let videoLessonId: string;
  let textLessonId: string;
  let optionalLessonId: string;

  beforeEach(async () => {
    contentRepo = new InMemoryLearningContentRepository();
    deliveryRepo = new InMemoryLearningDeliveryRepository();
    service = new LearningDeliveryService(
      deliveryRepo,
      contentRepo,
      new PrivateObjectStorageAdapter(),
      new DefaultVideoProviderAdapter(),
    );

    const course = contentRepo.seedCourse({
      courseName: 'Class 10 Mathematics',
      status: 'PUBLISHED',
    });
    courseId = course.id;
    contentRepo.seedEnrolment(student.userId, courseId);
    deliveryRepo.seedEnrolment(student.userId, courseId);
    contentRepo.seedTutorAssignment(tutorUser.userId, courseId);
    deliveryRepo.seedParentAuthorization(parentUser.userId, student.userId);

    const version = await contentRepo.createCourseVersion({
      courseId,
      versionNumber: 1,
      status: 'PUBLISHED',
      createdBy: tutorUser.userId,
    });

    const mod = await contentRepo.createModule({
      courseId,
      courseVersionId: version.id,
      title: 'Algebra',
      sequenceNumber: 1,
      estimatedDurationMinutes: 60,
      status: 'PUBLISHED',
      createdBy: tutorUser.userId,
    });

    const videoLesson = await contentRepo.createLesson({
      moduleId: mod.id,
      title: 'Quadratic Equations Video',
      lessonType: 'VIDEO',
      sequenceNumber: 1,
      durationMinutes: 2, // 120 seconds -> requires 96s watched (80%)
      isPreview: false,
      isMandatory: true,
      learningObjectives: [],
      status: 'PUBLISHED',
      createdBy: tutorUser.userId,
    });
    videoLessonId = videoLesson.id;

    const textLesson = await contentRepo.createLesson({
      moduleId: mod.id,
      title: 'Factorisation Summary',
      lessonType: 'TEXT',
      sequenceNumber: 2,
      durationMinutes: 10,
      isPreview: false,
      isMandatory: true,
      learningObjectives: [],
      status: 'PUBLISHED',
      createdBy: tutorUser.userId,
    });
    textLessonId = textLesson.id;

    const optionalLesson = await contentRepo.createLesson({
      moduleId: mod.id,
      title: 'Bonus Practice Sheet',
      lessonType: 'TEXT',
      sequenceNumber: 3,
      durationMinutes: 15,
      isPreview: false,
      isMandatory: false,
      learningObjectives: [],
      status: 'PUBLISHED',
      createdBy: tutorUser.userId,
    });
    optionalLessonId = optionalLesson.id;
  });

  /** Stands in for time passing since the student first opened the lesson. */
  const openedSecondsAgo = async (lessonId: string, seconds: number) => {
    const progress = await deliveryRepo.getLessonProgress(student.userId, lessonId);
    progress!.firstAccessedAt = new Date(Date.now() - seconds * 1000);
  };

  it('credits watch time no faster than real time, however many claims are sent', async () => {
    await service.startLesson(videoLessonId, { eventId: 'burst-start' }, student);
    for (let i = 0; i < 10; i++) {
      await service.heartbeatLesson(
        videoLessonId,
        { eventId: `burst-${i}`, occurredAt: new Date().toISOString(), deltaWatchedSeconds: 60 },
        student,
      );
    }
    const burst = await deliveryRepo.getLessonProgress(student.userId, videoLessonId);
    expect(burst!.watchedSeconds).toBeLessThanOrEqual(6);
    await expect(
      service.completeLesson(videoLessonId, { eventId: 'burst-done', occurredAt: new Date().toISOString() }, student),
    ).rejects.toThrow(BadRequestException);

    // Once that much time has really passed, the same claim is accepted.
    await openedSecondsAgo(videoLessonId, 300);
    for (let i = 0; i < 2; i++) {
      await service.heartbeatLesson(
        videoLessonId,
        { eventId: `later-${i}`, occurredAt: new Date().toISOString(), deltaWatchedSeconds: 60 },
        student,
      );
    }
    const later = await deliveryRepo.getLessonProgress(student.userId, videoLessonId);
    expect(later!.watchedSeconds).toBeGreaterThanOrEqual(120);
  });

  it('tracks video watch time, rejects forged completion without sufficient watch time, and ignores stale older-device updates', async () => {
    await service.startLesson(videoLessonId, { deviceId: 'android-1', eventId: 'evt-start-1' }, student);

    // Forged completion at 0s watched must fail
    await expect(
      service.completeLesson(
        videoLessonId,
        { eventId: 'evt-forged-1', occurredAt: new Date().toISOString(), videoPositionSeconds: 120 },
        student,
      ),
    ).rejects.toThrow(BadRequestException);

    await openedSecondsAgo(videoLessonId, 200);

    // Heartbeat 1 at t=+60s (delta capped at 60s -> watched=60s, pos=70s)
    const tNewer = new Date(Date.now() + 60_000).toISOString();
    await service.heartbeatLesson(
      videoLessonId,
      {
        eventId: 'evt-hb-1',
        deviceId: 'android-1',
        occurredAt: tNewer,
        videoPositionSeconds: 70,
        deltaWatchedSeconds: 100, // capped to 60s server-side!
      },
      student,
    );

    // Stale offline heartbeat from web-2 at earlier timestamp must NOT overwrite pos=70s back to 15s
    const tOlder = new Date(Date.now() + 10_000).toISOString();
    const staleRes = await service.heartbeatLesson(
      videoLessonId,
      {
        eventId: 'evt-hb-stale',
        deviceId: 'web-2',
        occurredAt: tOlder,
        videoPositionSeconds: 15,
        deltaWatchedSeconds: 40,
      },
      student,
    );
    expect(staleRes.staleIgnored).toBe(true);
    expect(staleRes.lessonProgress?.lastVideoPositionSeconds).toBe(70);
    expect(staleRes.lessonProgress?.watchedSeconds).toBe(100); // 60 + 40 >= 96s required

    // Duplicate eventId is idempotent
    const dupRes = await service.heartbeatLesson(
      videoLessonId,
      {
        eventId: 'evt-hb-1',
        deviceId: 'android-1',
        occurredAt: tNewer,
        videoPositionSeconds: 70,
        deltaWatchedSeconds: 60,
      },
      student,
    );
    expect(dupRes.duplicate).toBe(true);

    // Now watchedSeconds (100) >= 96 -> completion succeeds (1 of 2 mandatory lessons = 50%)
    const completeRes = await service.completeLesson(
      videoLessonId,
      { eventId: 'evt-complete-vid', occurredAt: new Date().toISOString(), videoPositionSeconds: 118 },
      student,
    );
    expect(completeRes.courseProgress?.totalRequiredLessons).toBe(2);
    expect(completeRes.courseProgress?.completedLessons).toBe(1);
    expect(completeRes.courseProgress?.progressPercentage).toBe(50);
    expect(completeRes.courseProgress?.courseStatus).toBe('IN_PROGRESS');
  });

  it('excludes optional lessons from denominator and completes course when all required lessons finish', async () => {
    // Complete optional lesson -> course progress remains 0%
    await service.startLesson(optionalLessonId, { eventId: 'opt-start' }, student);
    const optComplete = await service.completeLesson(
      optionalLessonId,
      { eventId: 'opt-done', occurredAt: new Date().toISOString(), confirmedCompletion: true },
      student,
    );
    expect(optComplete.courseProgress?.totalRequiredLessons).toBe(2);
    expect(optComplete.courseProgress?.completedLessons).toBe(0);
    expect(optComplete.courseProgress?.progressPercentage).toBe(0);

    // The video was opened online earlier: offline watch time cannot exceed the time since then.
    await service.startLesson(videoLessonId, { eventId: 'vid-online-start' }, student);
    await openedSecondsAgo(videoLessonId, 200);

    // Sync offline batch completing both required lessons
    const syncRes = await service.syncProgressBatch(
      {
        deviceId: 'ios-1',
        events: [
          {
            eventId: 'sync-1',
            lessonId: videoLessonId,
            eventType: 'LESSON_STARTED',
            occurredAt: '2026-12-11T10:00:00Z',
          },
          {
            eventId: 'sync-2',
            lessonId: videoLessonId,
            eventType: 'LESSON_HEARTBEAT',
            occurredAt: '2026-12-11T10:01:00Z',
            deltaWatchedSeconds: 60,
            videoPositionSeconds: 60,
          },
          {
            eventId: 'sync-3',
            lessonId: videoLessonId,
            eventType: 'LESSON_HEARTBEAT',
            occurredAt: '2026-12-11T10:02:00Z',
            deltaWatchedSeconds: 60,
            videoPositionSeconds: 115,
          },
          {
            eventId: 'sync-4',
            lessonId: videoLessonId,
            eventType: 'LESSON_COMPLETED',
            occurredAt: '2026-12-11T10:02:05Z',
            videoPositionSeconds: 115,
          },
          {
            eventId: 'sync-5',
            lessonId: textLessonId,
            eventType: 'LESSON_STARTED',
            occurredAt: '2026-12-11T10:03:00Z',
          },
          {
            eventId: 'sync-6',
            lessonId: textLessonId,
            eventType: 'LESSON_COMPLETED',
            occurredAt: '2026-12-11T10:04:00Z',
            confirmedCompletion: true,
          },
        ],
      },
      student,
    );
    expect(syncRes.processedCount).toBe(6);
    expect(syncRes.rejectedCount).toBe(0);

    const courseProg = await service.getCourseProgress(courseId, student);
    expect(courseProg?.completedLessons).toBe(2);
    expect(courseProg?.progressPercentage).toBe(100);
    expect(courseProg?.courseStatus).toBe('COMPLETED');
  });

  it('enforces student enrolment, parent authorization, and tutor assignment', async () => {
    await expect(service.getCourseOutline(courseId, outsiderStudent)).rejects.toThrow(
      ForbiddenException,
    );

    const parentView = await service.getParentChildProgressSummary(student.userId, parentUser);
    expect(parentView.studentId).toBe(student.userId);

    await expect(
      service.getParentChildProgressSummary(outsiderStudent.userId, parentUser),
    ).rejects.toThrow(ForbiddenException);

    const tutorAgg = await service.getTutorCourseProgressAggregate(courseId, tutorUser);
    expect(tutorAgg.courseId).toBe(courseId);
  });

  it('continueCourse selects first lesson, advances past completed last lesson, and flags allCompleted', async () => {
    const first = await service.continueCourse(courseId, student);
    expect(first.hasPublishedLessons).toBe(true);
    expect(first.allCompleted).toBe(false);
    expect(first.resumeLesson?.id).toBe(videoLessonId);

    // Start & manually complete textLessonId -> continueCourse must not reopen completed textLessonId
    await service.startLesson(textLessonId, { eventId: 'resume-start-1' }, student);
    await service.completeLesson(
      textLessonId,
      { eventId: 'resume-done-1', occurredAt: new Date().toISOString(), confirmedCompletion: true },
      student,
    );
    const next = await service.continueCourse(courseId, student);
    expect(next.allCompleted).toBe(false);
    expect(next.resumeLesson?.id).toBe(videoLessonId);
  });
});
