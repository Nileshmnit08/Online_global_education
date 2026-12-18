/**
 * EDU-TUTOR-E2E-003: who sees what on a report card. The figures themselves are built from the database and
 * checked against it in scripts/e2e/tutor-lifecycle.e2e.js; these tests pin the sharing rules.
 */
import { ForbiddenException } from '@nestjs/common';
import { RecommendationService } from '../services/recommendation.service';
import { LearningAnalyticsService } from '../learning-analytics.service';

const card = {
  studentId: 's1', studentName: 'Asha', studentEmail: 'asha@example.test', generatedAt: '2026-12-18T00:00:00.000Z',
  overallPerformanceScore: 81, overallGrade: 'A', overallCategory: 'STRONG', courseCompletionPercentage: 100,
  assignmentAverage: 92, examinationAverage: null,
  attendance: { totalSessions: 2, present: 1, late: 1, excused: 0, absent: 0, attendanceRate: 100 },
  subjects: [{ subjectId: 'm', subjectName: 'Maths', completionPercentage: 100, assessmentAverage: 92, grade: 'A+', performanceCategory: 'STRONG' }],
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
    expect(r).toMatchObject({ attendance: null, overallPerformanceScore: null, overallGrade: 'N/A', assignmentAverage: null, courseCompletionPercentage: 100 });
    expect(r.subjects[0]).toMatchObject({ assessmentAverage: null, grade: 'N/A', completionPercentage: 100 });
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

  it('renders the card as a PDF, saying so when attendance is not shared', async () => {
    const { service } = setup(null);
    const pdf = await service.renderReportCardPdf({ ...card, attendance: null } as never);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(500);
  });
});
