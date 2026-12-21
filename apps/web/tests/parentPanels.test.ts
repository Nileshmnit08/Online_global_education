import { describe, expect, it } from 'vitest';
import { attendanceSummary, learningSummary, notificationsSummary, progressSummary, type LinkedChild } from '@/lib/parentDashboard';

const child = (perms: string[]): LinkedChild => ({ studentId: 's1', studentName: 'Asha', accessStatus: 'ACTIVE', enrolmentCount: 1, grantedPermissions: perms });
const ALL = ['VIEW_PROGRESS', 'VIEW_ATTENDANCE', 'VIEW_ENROLMENT'];

describe('collapsed panel summaries', () => {
  it('says what is needed, not a number, before anything has been loaded', () => {
    expect(progressSummary(child(ALL))).toBe('Open to see subject progress');
    expect(attendanceSummary(child(ALL))).toBe('Open to see attendance');
  });
  it('explains a missing child or permission', () => {
    expect(progressSummary(null)).toBe('Needs a linked child');
    expect(attendanceSummary(null)).toBe('Needs a linked child');
    expect(learningSummary(null, undefined)).toBe('Needs a linked child');
    expect(progressSummary(child([]))).toBe('Not shared with you');
    expect(attendanceSummary(child(['VIEW_PROGRESS']))).toBe('Not shared with you');
    expect(attendanceSummary(child(['VIEW_ATTENDANCE']))).toBe('Needs progress sharing too');
  });
  it('turns into the real values once the details are known', () => {
    expect(progressSummary(child(ALL), { examinationAverage: 77, subjects: [{}, {}] })).toBe('Exam average 77% · 2 subjects');
    expect(progressSummary(child(ALL), { examinationAverage: null, subjects: [{}] })).toBe('1 subject');
    expect(progressSummary(child(ALL), { examinationAverage: null, subjects: [] })).toBe('No subject progress yet');
    expect(attendanceSummary(child(ALL), { attendance: { totalSessions: 8, attendanceRate: 75 } })).toBe('75% of marked classes attended');
  });
  it('never shows 0% for no marked classes', () => {
    expect(attendanceSummary(child(ALL), { attendance: { totalSessions: 0, attendanceRate: null } })).toBe('No classes marked yet');
    expect(attendanceSummary(child(ALL), { attendance: null })).toBe('Not shared with you');
  });
  it('counts active courses from the dashboard answer, and respects a restricted overview', () => {
    expect(learningSummary(child(ALL), { activeCourses: [{ id: 'a', courseId: 'c' }] })).toBe('1 active course');
    expect(learningSummary(child(ALL), { activeCourses: [{ id: 'a', courseId: 'c' }, { id: 'b', courseId: 'd' }] })).toBe('2 active courses');
    expect(learningSummary(child(ALL), { status: 'RESTRICTED' })).toBe('Not shared with you');
    expect(learningSummary(child(ALL), undefined)).toBe('Not shared with you');
  });
  it('uses the real unread count and never a placeholder', () => {
    expect(notificationsSummary(3)).toBe('3 unread');
    expect(notificationsSummary(0)).toBe('No unread notifications');
    expect(notificationsSummary(undefined)).toBe('Checking…');
    expect(notificationsSummary(null, true)).toBe('Could not load the count');
  });
});
