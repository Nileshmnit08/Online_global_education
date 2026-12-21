'use client';

import { CalendarCheck } from 'lucide-react';
import { useState } from 'react';
import { useApi } from '@/components/query';
import { Button, EmptyState, ErrorState, LoadingState, StatCard, Table } from '@/components/ui';

/**
 * EDU-TUTOR-E2E-004: the learner's own attendance, read from the class registers tutors keep
 * (GET /students/me/attendance). The browser sends no student id; nothing here is calculated from anything else.
 */
export interface AttendanceTally {
  present: number;
  late: number;
  excused: number;
  absent: number;
  totalSessions: number;
  attendanceRate: number | null;
}
export interface MyAttendance {
  summary: AttendanceTally;
  byCourse: (AttendanceTally & { courseId: string | null; courseTitle: string | null })[];
  items: {
    id: string;
    status: 'PRESENT' | 'LATE' | 'EXCUSED' | 'ABSENT';
    classTitle: string;
    startAt: string;
    courseTitle: string | null;
    bookingType: string;
    deliveryFormat: string;
  }[];
  total: number;
  page: number;
  limit: number;
}

export const PAGE_SIZE = 20;
export const myAttendancePath = (page = 1, limit = PAGE_SIZE) => `/students/me/attendance?page=${page}&limit=${limit}`;

/** The rate, or why there is none. A class nobody marked is not counted, so "none marked" is not 0%. */
export function rateText(t: AttendanceTally | undefined) {
  if (!t) return '—';
  return t.totalSessions === 0 || t.attendanceRate === null ? '—' : `${t.attendanceRate}%`;
}
export function rateNote(t: AttendanceTally | undefined) {
  if (!t) return undefined;
  return t.totalSessions === 0 ? 'No classes marked yet' : `${t.present + t.late} of ${t.totalSessions} marked classes attended`;
}

const STATUS: Record<string, string> = { PRESENT: 'Present', LATE: 'Late', EXCUSED: 'Excused', ABSENT: 'Absent' };
const FORMAT: Record<string, string> = { ONLINE: 'Online', OFFLINE: 'In person' };
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** One read of the first page feeds the summary card; the page itself reads one page at a time. */
export function useMyAttendance(page = 1) {
  return useApi<MyAttendance>(myAttendancePath(page), { keepPrevious: true });
}

export function MyAttendanceSection() {
  const [page, setPage] = useState(1);
  const q = useMyAttendance(page);
  if (q.isError) return <ErrorState message={q.error.message} onRetry={() => void q.refetch()} />;
  if (!q.data) return <LoadingState label="Loading attendance" />;
  const a = q.data;
  const pages = Math.max(1, Math.ceil(a.total / a.limit));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard icon={CalendarCheck} label="Marked classes" value={a.summary.totalSessions} />
        <StatCard icon={CalendarCheck} label="Attended" value={a.summary.present + a.summary.late} note={`${a.summary.present} present, ${a.summary.late} late`} />
        <StatCard icon={CalendarCheck} label="Excused" value={a.summary.excused} />
        <StatCard icon={CalendarCheck} label="Absent" value={a.summary.absent} />
        <StatCard icon={CalendarCheck} label="Attendance rate" value={rateText(a.summary)} note={rateNote(a.summary)} />
      </div>
      {a.summary.totalSessions === 0 ? (
        <EmptyState title="No classes marked yet">Your attendance appears here once a tutor marks the register for one of your classes.</EmptyState>
      ) : (
        <>
          <div>
            <h3 className="mb-2 text-sm font-semibold">By course</h3>
            <Table head={['Course', 'Classes marked', 'Present', 'Late', 'Excused', 'Absent', 'Rate']}
              rows={a.byCourse.map((c) => [c.courseTitle ?? 'Not linked to a course', c.totalSessions, c.present, c.late, c.excused, c.absent, rateText(c)])} />
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold">Classes</h3>
            <Table head={['Class', 'Course', 'When', 'Format', 'Status']}
              rows={a.items.map((r) => [r.classTitle, r.courseTitle ?? '—', when(r.startAt), `${FORMAT[r.deliveryFormat] ?? r.deliveryFormat}${r.bookingType === 'GROUP' ? ', group' : ''}`, STATUS[r.status] ?? r.status])} />
            {pages > 1 && (
              <nav aria-label="Attendance pages" className="mt-3 flex items-center justify-between gap-2 text-sm">
                <Button disabled={page <= 1 || q.isFetching} onClick={() => setPage((p) => p - 1)}>Previous</Button>
                <span>Page {page} of {pages}</span>
                <Button disabled={page >= pages || q.isFetching} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </nav>
            )}
          </div>
        </>
      )}
      <p className="text-xs text-slate-500">
        Attended means marked present or late. The rate is over classes a tutor has marked; a class not yet marked is not counted, and is never shown as an absence.
      </p>
    </div>
  );
}
