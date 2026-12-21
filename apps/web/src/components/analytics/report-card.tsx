'use client';

import { Download } from 'lucide-react';
import { useState } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, ErrorState, LoadingState, Table } from '@/components/ui';
import { apiFile } from '@/lib/api';

export interface ReportCardAttendance {
  totalSessions: number;
  present: number;
  late: number;
  excused: number;
  absent: number;
  attendanceRate: number | null;
}
export interface ReportCardData {
  studentId: string;
  studentName: string;
  studentEmail: string | null;
  generatedAt: string;
  courseCompletionPercentage: number | null;
  assignmentAverage: number | null;
  examinationAverage: number | null;
  /** Null when a parent's link does not share attendance. */
  attendance: ReportCardAttendance | null;
  subjects: {
    subjectId: string;
    subjectName: string;
    completionPercentage: number | null;
    assessmentAverage: number | null;
    grade: string;
    performanceCategory: string;
  }[];
  /** Courses counted in the summary whose course has no subject set, so they are in no subject row. */
  coursesWithoutSubject?: number;
}

/** The API path of each audience's report card. The PDF is the same path with /pdf on the end. */
export const reportCardPath = {
  student: () => '/analytics/students/me/report-card',
  tutor: (studentId: string) => `/analytics/tutors/me/students/${studentId}/report-card`,
  parent: (studentId: string) => `/analytics/parents/me/children/${studentId}/report-card`,
};

export const CATEGORY: Record<string, string> = {
  STRONG: 'Strong', GOOD: 'Good', NEEDS_ATTENTION: 'Needs attention', CRITICAL: 'Critical', INSUFFICIENT_DATA: 'Not enough data',
};
export const percent = (v: number | null | undefined) => (v === null || v === undefined ? 'Not available' : `${v}%`);

/** How attendance reads on the card: a rate with its counts, "no classes marked yet", or "not shared". */
export function attendanceLine(a: ReportCardAttendance | null) {
  if (!a) return 'Not shared with you';
  if (!a.totalSessions) return 'No classes marked yet';
  return `${percent(a.attendanceRate)} (${a.present} present, ${a.late} late, ${a.excused} excused, ${a.absent} absent of ${a.totalSessions})`;
}

/**
 * A report card built by the API from recorded progress, released marks and the attendance register.
 * Nothing on it is calculated in the browser.
 */
export function ReportCard({ path, note }: { path: string; note?: string }) {
  const card = useApi<ReportCardData>(path, { refetchOnMount: 'always' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const download = async () => {
    setBusy(true);
    setError('');
    try {
      const url = URL.createObjectURL(await apiFile(`${path}/pdf`));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'report-card.pdf';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The download failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (card.isError) return <Card title="Report card"><ErrorState message={card.error.message} onRetry={() => void card.refetch()} /></Card>;
  if (!card.data) return <Card title="Report card"><LoadingState label="Loading report card" /></Card>;
  const c = card.data;
  return (
    <Card
      title="Report card"
      action={<Button busy={busy} onClick={() => void download()} aria-label="Download report card as PDF"><Download className="size-4" aria-hidden /> Download PDF</Button>}
    >
      {error && <p role="alert" className="mb-2 text-xs text-red-600">{error}</p>}
      <p className="text-sm font-semibold">{c.studentName}</p>
      <p className="text-xs text-slate-500">Generated {new Date(c.generatedAt).toLocaleString()}</p>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Report card summary">
        {/* No blended overall score or grade: subjects are graded on their own, in the table below. */}
        {([
          ['Course completion', percent(c.courseCompletionPercentage)],
          ['Assignment average', percent(c.assignmentAverage)],
          ['Examination average', percent(c.examinationAverage)],
          ['Attendance', attendanceLine(c.attendance)],
        ] as const).map(([k, v]) => (
          <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="text-sm font-semibold">{v}</dd></div>
        ))}
      </dl>
      <div className="mt-4">
        {c.subjects.length
          ? <Table head={['Subject', 'Completion', 'Assessment average', 'Grade', 'Standing']} rows={c.subjects.map((s) => [s.subjectName, percent(s.completionPercentage), percent(s.assessmentAverage), s.grade, CATEGORY[s.performanceCategory] ?? s.performanceCategory])} />
          : <p className="text-sm text-slate-600">No subject has lessons, set work or published results on this card yet.</p>}
        {!!c.coursesWithoutSubject && (
          <p className="mt-2 text-xs text-slate-500">
            {c.coursesWithoutSubject === 1 ? '1 course has' : `${c.coursesWithoutSubject} courses have`} no subject set, so {c.coursesWithoutSubject === 1 ? 'it is' : 'they are'} counted in the summary above only.
          </p>
        )}
      </div>
      {note && <p className="mt-3 text-xs text-slate-500">{note}</p>}
    </Card>
  );
}
