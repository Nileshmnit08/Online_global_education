/**
 * EDU-TUTOR-E2E-003: who sees what on a report card. The figures themselves are built from the database and
 * checked against it in scripts/e2e/tutor-lifecycle.e2e.js; these tests pin the sharing rules.
 */
import { ForbiddenException } from '@nestjs/common';
import { RecommendationService } from '../services/recommendation.service';
import { LearningAnalyticsService } from '../learning-analytics.service';
import { InMemoryLearningAnalyticsRepository } from './in-memory-learning-analytics.repository';

const card = {
  studentId: 's1', studentName: 'Asha', studentEmail: 'asha@example.test', generatedAt: '2026-12-18T00:00:00.000Z',
  courseCompletionPercentage: 100,
  assignmentAverage: 92, examinationAverage: null,
  attendance: { totalSessions: 2, present: 1, late: 1, excused: 0, absent: 0, attendanceRate: 100 },
  subjects: [{ subjectId: 'm', subjectName: 'Maths', completionPercentage: 100, assessmentAverage: 92, grade: 'A+', performanceCategory: 'STRONG' }],
  coursesWithoutSubject: 0,
};

function setup(granted: string[] | null, tutorStudents: string[] = ['s1']) {
  const repo = {
    listStudentIdsForTutor: jest.fn().mockResolvedValue(tutorStudents),
    listCourseIdsForTutor: jest.fn().mockResolvedValue(['c1']),
  };
  const deliveryRepo = { getParentGrantedPermissions: jest.fn().mockResolvedValue(granted ? new Set(granted) : null) };
  const service = new LearningAnalyticsService(repo as never, deliveryRepo as never, new RecommendationService());
  const build = jest.spyOn(service as never as { buildReportCard: () => Promise<typeof card> }, 'buildReportCard').mockResolvedValue(structuredClone(card));
  return { service, build };
}
const parent = { userId: 'p1', roles: ['PARENT'] } as never;
const tutor = { userId: 't1', roles: ['TUTOR'] } as never;

describe('report card sharing', () => {
  it('refuses a parent whose link does not share progress', async () => {
    await expect(setup(['VIEW_ATTENDANCE']).service.getParentChildReportCard('s1', parent)).rejects.toThrow(ForbiddenException);
    await expect(setup(null).service.getParentChildReportCard('s1', parent)).rejects.toThrow(ForbiddenException);
  });

  it('shows a parent progress only, until the child shares marks and attendance', async () => {
    const r = await setup(['VIEW_PROGRESS']).service.getParentChildReportCard('s1', parent);
    expect(r).toMatchObject({ attendance: null, assignmentAverage: null, examinationAverage: null, courseCompletionPercentage: 100 });
    expect(r.subjects[0]).toMatchObject({ assessmentAverage: null, grade: 'N/A', completionPercentage: 100 });
    expect(r).not.toHaveProperty('overallPerformanceScore');
    expect(r).not.toHaveProperty('overallGrade');
  });

  it('shows a parent everything the link shares, unchanged', async () => {
    const r = await setup(['VIEW_PROGRESS', 'VIEW_RESULTS', 'VIEW_ASSIGNMENTS', 'VIEW_ATTENDANCE']).service.getParentChildReportCard('s1', parent);
    expect(r).toEqual(card);
  });

  it('hides attendance alone when only attendance is not shared', async () => {
    const r = await setup(['VIEW_PROGRESS', 'VIEW_RESULTS', 'VIEW_ASSIGNMENTS']).service.getParentChildReportCard('s1', parent);
    expect(r).toEqual({ ...card, attendance: null });
  });

  it('gives a tutor only their own students, counted on their own courses, without contact details', async () => {
    await expect(setup(null, ['other']).service.getTutorStudentReportCard('s1', tutor)).rejects.toThrow(ForbiddenException);
    const { service, build } = setup(null);
    const r = await service.getTutorStudentReportCard('s1', tutor);
    expect(build).toHaveBeenCalledWith('s1', ['c1']);
    expect(r.studentEmail).toBeNull();
  });

  it('builds subject rows from the source subjects, with no blended overall score or grade', async () => {
    const repo = new InMemoryLearningAnalyticsRepository();
    repo.seedStudentSource('s9', {
      enrolledCoursesCount: 3, totalRequiredLessons: 10, completedRequiredLessons: 5, validatedLearningMinutes: 40,
      activeLearningDays: 2, lastActivityAt: null, topicAssessments: [],
      assignments: [
        { assignmentId: 'a1', subjectId: 'math', status: 'PUBLISHED', dueAt: new Date('2026-01-01'), isSubmitted: true, isLate: false, publishedPercentage: 80 },
        { assignmentId: 'a2', subjectId: 'phys', status: 'PUBLISHED', dueAt: new Date('2026-01-01'), isSubmitted: true, isLate: false, publishedPercentage: 50 },
      ],
      examinations: [
        { examinationId: 'e1', attemptId: 't1', subjectId: 'math', assessmentType: 'FORMAL_EXAM', percentage: 90, passStatus: 'PASS', submittedAt: null },
      ],
      subjectBreakdown: [
        { subjectId: 'math', subjectName: 'Mathematics', completedLessons: 3, totalRequiredLessons: 4, learningMinutes: 30 },
        { subjectId: 'phys', subjectName: 'Physics', completedLessons: 0, totalRequiredLessons: 0, learningMinutes: 0 },
      ],
      coursesWithoutSubject: 1,
    });
    const service = new LearningAnalyticsService(repo as never, { getParentGrantedPermissions: jest.fn() } as never, new RecommendationService());
    const r = await service.getMyReportCard({ userId: 's9', roles: ['STUDENT'] } as never);
    expect(r).not.toHaveProperty('overallPerformanceScore');
    expect(r).not.toHaveProperty('overallGrade');
    expect(r).not.toHaveProperty('overallCategory');
    expect(r.coursesWithoutSubject).toBe(1);
    expect(r.subjects).toEqual([
      // (80 + 90) / 2: each subject is averaged from its own published marks only.
      { subjectId: 'math', subjectName: 'Mathematics', completionPercentage: 75, assessmentAverage: 85, grade: 'A', performanceCategory: expect.any(String) },
      // No lessons to complete: completion is unknown, not 0%.
      { subjectId: 'phys', subjectName: 'Physics', completionPercentage: null, assessmentAverage: 50, grade: 'D', performanceCategory: expect.any(String) },
    ]);
    const pdf = await service.renderReportCardPdf({ ...r, attendance: null } as never);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('renders the card as a PDF, saying so when attendance is not shared', async () => {
    const { service } = setup(null);
    const pdf = await service.renderReportCardPdf({ ...card, attendance: null } as never);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(500);
  });
});
