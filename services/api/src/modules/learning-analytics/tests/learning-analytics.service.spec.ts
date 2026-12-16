import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AuthenticatedUser } from '../../identity/interfaces/identity.interfaces';
import { InMemoryLearningDeliveryRepository } from '../../learning-delivery/tests/in-memory-learning-delivery.repository';
import { LearningAnalyticsService } from '../learning-analytics.service';
import { RecommendationService } from '../services/recommendation.service';
import { InMemoryLearningAnalyticsRepository } from './in-memory-learning-analytics.repository';

describe('EDU-035: LearningAnalyticsService Unit Tests', () => {
  let repo: InMemoryLearningAnalyticsRepository;
  let deliveryRepo: InMemoryLearningDeliveryRepository;
  let service: LearningAnalyticsService;

  const studentId = randomUUID();
  const emptyStudentId = randomUUID();
  const subjectMathId = randomUUID();
  const topicId = randomUUID();

  const admin: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['ACADEMIC_MANAGER'],
    email: 'admin@edu.test',
    mobileNumber: null,
  };
  const tutor: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['TUTOR'],
    email: 'tutor@edu.test',
    mobileNumber: null,
  };
  const parent: AuthenticatedUser = {
    userId: randomUUID(),
    sessionId: randomUUID(),
    roles: ['PARENT'],
    email: 'parent@edu.test',
    mobileNumber: null,
  };

  beforeEach(() => {
    repo = new InMemoryLearningAnalyticsRepository();
    deliveryRepo = new InMemoryLearningDeliveryRepository();
    service = new LearningAnalyticsService(repo, deliveryRepo, new RecommendationService());

    repo.seedTutorStudents(tutor.userId, [studentId]);
    deliveryRepo.seedParentAuthorization(parent.userId, studentId);

    repo.seedStudentSource(studentId, {
      enrolledCoursesCount: 2,
      totalRequiredLessons: 10,
      completedRequiredLessons: 6,
      validatedLearningMinutes: 180,
      activeLearningDays: 4,
      lastActivityAt: new Date(Date.now() - 10 * 24 * 3600 * 1000), // inactive > 5 days
      assignments: [
        {
          assignmentId: randomUUID(),
          subjectId: subjectMathId,
          status: 'PUBLISHED',
          dueAt: new Date(Date.now() + 86400_000),
          isSubmitted: true,
          isLate: false,
          publishedPercentage: 80,
        },
        {
          assignmentId: randomUUID(),
          subjectId: subjectMathId,
          status: 'PUBLISHED',
          dueAt: new Date(Date.now() + 86400_000),
          isSubmitted: false,
          isLate: false,
          publishedPercentage: null,
        },
        {
          // Cancelled assignment must be excluded from denominator!
          assignmentId: randomUUID(),
          subjectId: subjectMathId,
          status: 'CANCELLED',
          dueAt: new Date(),
          isSubmitted: false,
          isLate: false,
          publishedPercentage: null,
        },
      ],
      examinations: [
        {
          examinationId: randomUUID(),
          attemptId: randomUUID(),
          subjectId: subjectMathId,
          assessmentType: 'FORMAL_EXAM',
          percentage: 90,
          passStatus: 'PASS',
          submittedAt: new Date(),
        },
        {
          // Practice quiz must not skew FORMAL_EXAM average!
          examinationId: randomUUID(),
          attemptId: randomUUID(),
          subjectId: subjectMathId,
          assessmentType: 'PRACTICE_QUIZ',
          percentage: 40,
          passStatus: 'FAIL',
          submittedAt: new Date(),
        },
      ],
      subjectBreakdown: [
        {
          subjectId: subjectMathId,
          subjectName: 'Mathematics',
          completedLessons: 6,
          totalRequiredLessons: 10,
          learningMinutes: 180,
        },
      ],
      topicAssessments: [
        { topicId, scorePercentage: 52, completionPercentage: 60 },
      ],
    });
  });

  it('handles zero-denominator & insufficient-data safely without fabricating scores', async () => {
    const emptyOverview = await service.getStudentOverview(emptyStudentId);
    expect(emptyOverview.hasSufficientData).toBe(false);
    expect(emptyOverview.overallPerformanceScore).toBeNull();
    expect(emptyOverview.overallCategory).toBe('INSUFFICIENT_DATA');
    expect(emptyOverview.courseCompletionPercentage).toBeNull();
  });

  it('excludes cancelled assignments, separates practice quizzes from formal exams, and generates explainable recommendations', async () => {
    const overview = await service.getStudentOverview(studentId);
    expect(overview.hasSufficientData).toBe(true);
    expect(overview.courseCompletionPercentage).toBe(60); // 6/10
    expect(overview.assignmentSubmissionRate).toBe(50); // 1/2 (cancelled excluded!)
    expect(overview.assignmentAveragePercentage).toBe(80);
    expect(overview.examinationAveragePercentage).toBe(90); // practice quiz (40%) excluded!

    const recs = await service.getStudentRecommendations(studentId);
    const types = recs.map((r) => r.recommendationType);
    expect(types).toContain('INCOMPLETE_LESSONS');
    expect(types).toContain('LOW_TOPIC_PERFORMANCE');
    expect(types).toContain('PENDING_ASSIGNMENT');
    expect(types).toContain('LEARNING_INACTIVITY');
    expect(recs[0].reason.length).toBeGreaterThan(10);
  });

  it('validates configurable KPI weights and enforces tutor/parent isolation', async () => {
    expect(() =>
      service.configureWeights(
        {
          examinationWeight: 50,
          assignmentWeight: 50,
          courseCompletionWeight: 10,
          consistencyWeight: 10,
        },
        admin,
      ),
    ).toThrow(BadRequestException);

    const updatedWeights = service.configureWeights(
      {
        examinationWeight: 50,
        assignmentWeight: 25,
        courseCompletionWeight: 15,
        consistencyWeight: 10,
      },
      admin,
    );
    expect(updatedWeights.examinationWeight).toBe(50);

    await expect(service.getTutorStudentDetail(emptyStudentId, tutor)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(service.getParentChildOverview(emptyStudentId, parent)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('shows a parent marks only for what the student shared, and nothing without progress sharing (EDU-E2E-002 D7)', async () => {
    // Progress and assignments shared, results not.
    deliveryRepo.seedParentAuthorization(parent.userId, studentId, ['VIEW_PROGRESS', 'VIEW_ASSIGNMENTS']);
    const overview = await service.getParentChildOverview(studentId, parent);
    expect(overview).toMatchObject({
      courseCompletionPercentage: 60,
      assignmentAveragePercentage: 80,
      assignmentSubmissionRate: 50,
      examinationAveragePercentage: null,
      overallPerformanceScore: null,
      withheld: ['examinationAveragePercentage', 'overallPerformanceScore'],
    });
    const progress = await service.getParentChildProgress(studentId, parent);
    expect(progress.examinations).toBeNull();
    expect(progress.assignments).toMatchObject({ averageMarksPercentage: 80 });
    expect((await service.getParentChildSubjects(studentId, parent))[0].assessmentAverage).toBeNull();

    // Everything shared: nothing withheld.
    deliveryRepo.seedParentAuthorization(parent.userId, studentId);
    const full = await service.getParentChildOverview(studentId, parent);
    expect(full).toMatchObject({ examinationAveragePercentage: 90, withheld: [] });
    expect(full.overallPerformanceScore).not.toBeNull();

    // Results shared but not progress, or nothing at all: refused.
    for (const granted of [['VIEW_RESULTS', 'VIEW_ASSIGNMENTS'], []]) {
      deliveryRepo.seedParentAuthorization(parent.userId, studentId, granted);
      await expect(service.getParentChildOverview(studentId, parent)).rejects.toThrow(ForbiddenException);
      await expect(service.getParentChildProgress(studentId, parent)).rejects.toThrow(ForbiddenException);
    }
  });

  it('shows a tutor only what happened on their own courses (EDU-WEB-021)', async () => {
    const mine = randomUUID();
    const studentId = randomUUID();
    repo.tutorCourses.set(tutor.userId, [mine]);
    repo.seedTutorStudents(tutor.userId, [studentId]);
    repo.seedCourseStudents(mine, [studentId]);

    await service.getTutorStudentDetail(studentId, tutor);
    await service.getTutorStudentsSummary(tutor);
    await service.getTutorCourseAnalytics(mine, tutor);
    expect(repo.sourceReads.length).toBeGreaterThan(0);
    for (const read of repo.sourceReads) expect(read.courseIds).toEqual([mine]);

    repo.sourceReads = [];
    await expect(service.getTutorCourseAnalytics(randomUUID(), tutor)).rejects.toThrow(ForbiddenException);
    expect(repo.sourceReads).toHaveLength(0);

    await service.getTutorStudentDetail(studentId, admin);
    for (const read of repo.sourceReads) expect(read.courseIds).toBeUndefined();
  });

  it('lists the learners of every assigned course in one call and never another tutor’s (EDU-PERF-001)', async () => {
    const [a, b, empty, someoneElses] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const [s1, s2] = [randomUUID(), randomUUID()];
    repo.tutorCourses.set(tutor.userId, [a, b, empty]);
    repo.seedCourseStudents(a, [s1, s2]);
    repo.seedCourseStudents(b, [s1]);
    repo.seedCourseStudents(someoneElses, [s2]);

    const result = await service.getTutorCourseLearners(tutor);
    expect(result.courses.map((c) => c.courseId)).toEqual([a, b, empty]);
    expect(result.courses.map((c) => c.learnerCount)).toEqual([2, 1, 0]);
    expect(result.courses[0].studentIds.sort()).toEqual([s1, s2].sort());
    expect(result.courses.some((c) => c.courseId === someoneElses)).toBe(false);
    // No per-student analytics are computed for this summary.
    expect(repo.sourceReads).toHaveLength(0);
  });
});
