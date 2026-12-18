import { describe, expect, it } from 'vitest';
import { attendanceLine, percent, reportCardPath } from '@/components/analytics/report-card';
import { filtersFromSearch } from '@/components/analytics/data';
import { registerEntries, type RegisterRow } from '@/components/classes/attendance-register';
import { reportableChildren } from '@/components/parent/report-cards';
import { NO_FILTERS } from '@/lib/analytics';
import { learningPaths } from '@/lib/course';

const ID = '3f1c2a4e-9b7d-4c1a-8e2f-0a1b2c3d4e5f';
const row = (studentId: string, attendanceStatus: RegisterRow['attendanceStatus'] = 'PENDING', notes: string | null = null): RegisterRow =>
  ({ studentId, studentName: studentId, studentCode: null, attendanceStatus, notes });

describe('attendance register entries (EDU-TUTOR-E2E-003)', () => {
  it('sends only rows that are marked, now or before', () => {
    const rows = [row('a'), row('b', 'LATE'), row('c')];
    expect(registerEntries(rows, { a: 'PRESENT' }, {})).toEqual([
      { studentId: 'a', status: 'PRESENT' },
      { studentId: 'b', status: 'LATE' },
    ]);
  });
  it('a new mark replaces the saved one, and notes are trimmed or left out', () => {
    const rows = [row('a', 'ABSENT', 'old'), row('b')];
    expect(registerEntries(rows, { a: 'EXCUSED', b: 'ABSENT' }, { a: '  doctor  ', b: '   ' })).toEqual([
      { studentId: 'a', status: 'EXCUSED', notes: 'doctor' },
      { studentId: 'b', status: 'ABSENT' },
    ]);
  });
  it('keeps a saved note when the tutor does not change it', () => {
    expect(registerEntries([row('a', 'PRESENT', 'on time')], {}, {})).toEqual([{ studentId: 'a', status: 'PRESENT', notes: 'on time' }]);
  });
  it('sends nothing for an unmarked register', () => {
    expect(registerEntries([row('a'), row('b')], {}, {})).toEqual([]);
  });
});

describe('report card display', () => {
  it('reads attendance as shared, empty or not shared, never as a guess', () => {
    expect(attendanceLine(null)).toBe('Not shared with you');
    expect(attendanceLine({ totalSessions: 0, present: 0, late: 0, excused: 0, absent: 0, attendanceRate: null })).toBe('No classes marked yet');
    expect(attendanceLine({ totalSessions: 4, present: 2, late: 1, excused: 0, absent: 1, attendanceRate: 75 }))
      .toBe('75% (2 present, 1 late, 0 excused, 1 absent of 4)');
  });
  it('shows a missing figure as not available, and zero as zero', () => {
    expect(percent(null)).toBe('Not available');
    expect(percent(0)).toBe('0%');
  });
  it('asks each audience’s own endpoint', () => {
    expect(reportCardPath.student()).toBe('/analytics/students/me/report-card');
    expect(reportCardPath.tutor(ID)).toBe(`/analytics/tutors/me/students/${ID}/report-card`);
    expect(reportCardPath.parent(ID)).toBe(`/analytics/parents/me/children/${ID}/report-card`);
  });
  it('offers a parent only children whose active link shares progress', () => {
    const kids = [
      { studentId: '1', studentName: 'A', accessStatus: 'ACTIVE', grantedPermissions: ['VIEW_PROGRESS'] },
      { studentId: '2', studentName: 'B', accessStatus: 'ACTIVE', grantedPermissions: ['VIEW_ASSIGNMENTS'] },
      { studentId: '3', studentName: 'C', accessStatus: 'SUSPENDED', grantedPermissions: ['VIEW_PROGRESS'] },
    ];
    expect(reportableChildren(kids).map((k) => k.studentId)).toEqual(['1']);
  });
});

describe('Learn Mode routes (CR-01, CR-02)', () => {
  it('keeps a tutor’s certificates inside the tutor portal', () => {
    expect(learningPaths('/tutor/learn/certificates').certificatesHref).toBe('/tutor/learn/certificates');
    expect(learningPaths('/student/certificates').certificatesHref).toBe('/student/certificates');
  });
  it('opens progress on the course the link came from', () => {
    expect(learningPaths('/tutor/learn/courses/x').courseProgressHref(ID)).toBe(`/tutor/learn/progress?courseId=${ID}`);
    expect(learningPaths('/student/courses/x').courseProgressHref(ID)).toBe(`/student/analytics?courseId=${ID}`);
  });
  it('the analytics filters take a course id from the address and ignore anything else', () => {
    expect(filtersFromSearch(`?courseId=${ID}`)).toEqual({ ...NO_FILTERS, courseId: ID });
    expect(filtersFromSearch('?courseId=<script>')).toEqual(NO_FILTERS);
    expect(filtersFromSearch('')).toEqual(NO_FILTERS);
  });
});
