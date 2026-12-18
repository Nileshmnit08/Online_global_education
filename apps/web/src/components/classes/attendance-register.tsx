'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Problem } from '@/components/admin-courses/shared';
import { useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { api } from '@/lib/api';

export const ATTENDANCE_STATUSES = ['PRESENT', 'LATE', 'EXCUSED', 'ABSENT'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export interface RegisterRow {
  studentId: string;
  studentName: string;
  studentCode: string | null;
  attendanceStatus: AttendanceStatus | 'PENDING';
  notes: string | null;
}
export interface Register {
  id: string;
  deliveryFormat?: 'ONLINE' | 'OFFLINE';
  bookingType?: 'PRIVATE' | 'GROUP';
  venueName?: string | null;
  participants: RegisterRow[];
}

const LABEL: Record<AttendanceStatus, string> = { PRESENT: 'Present', LATE: 'Late', EXCUSED: 'Excused', ABSENT: 'Absent' };

/** The entries to send: every row the tutor has marked, with its note when there is one. */
export function registerEntries(rows: RegisterRow[], marks: Record<string, AttendanceStatus>, notes: Record<string, string>) {
  return rows
    .map((r) => ({ r, status: marks[r.studentId] ?? (r.attendanceStatus === 'PENDING' ? undefined : r.attendanceStatus) }))
    .filter((x): x is { r: RegisterRow; status: AttendanceStatus } => !!x.status)
    .map(({ r, status }) => {
      const note = (notes[r.studentId] ?? r.notes ?? '').trim();
      return { studentId: r.studentId, status, ...(note ? { notes: note } : {}) };
    });
}

/**
 * The tutor's register for one class: online, in person (offline) and group classes alike.
 * Shown once the class has started; the API refuses attendance before then.
 */
export function AttendanceRegister({ classId }: { classId: string }) {
  const path = `/tutors/me/classes/${classId}/attendance`;
  const register = useApi<Register>(path, { refetchOnMount: 'always' });
  const client = useQueryClient();
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState('');

  const save = useMutation({
    mutationFn: (entries: ReturnType<typeof registerEntries>) =>
      api<{ saved: number }>(path, { method: 'POST', body: JSON.stringify({ entries }) }),
    onMutate: () => setSaved(''),
    onSuccess: (r) => { setSaved(`Attendance saved for ${r.saved} student${r.saved === 1 ? '' : 's'}.`); setMarks({}); setNotes({}); void client.invalidateQueries(); },
  });

  const title = register.data?.deliveryFormat === 'OFFLINE' ? 'Attendance register (in person)' : 'Attendance register';
  if (register.isError) return <Card title={title}><ErrorState message={register.error.message} onRetry={() => void register.refetch()} /></Card>;
  if (!register.data) return <Card title={title}><LoadingState /></Card>;
  const rows = register.data.participants;
  if (!rows.length) return <Card title={title}><EmptyState title="No students in this class">There is no one to mark.</EmptyState></Card>;
  const entries = registerEntries(rows, marks, notes);

  return (
    <Card title={title}>
      {register.data.deliveryFormat === 'OFFLINE' && register.data.venueName && (
        <p className="mb-3 text-sm text-slate-600">Venue: {register.data.venueName}</p>
      )}
      <form
        aria-label="Attendance register"
        className="space-y-3"
        onSubmit={(e) => { e.preventDefault(); if (entries.length && !save.isPending) save.mutate(entries); }}
      >
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
          {rows.map((r) => {
            const current = marks[r.studentId] ?? (r.attendanceStatus === 'PENDING' ? undefined : r.attendanceStatus);
            return (
              <li key={r.studentId} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold">{r.studentName}</p>
                  {r.studentCode && <p className="text-xs text-slate-500">{r.studentCode}</p>}
                </div>
                <fieldset className="flex flex-wrap items-center gap-2">
                  <legend className="sr-only">Attendance for {r.studentName}</legend>
                  {ATTENDANCE_STATUSES.map((s) => (
                    <label key={s} className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold ${current === s ? 'border-(--accent) bg-(--accent) text-white' : 'border-slate-300 text-slate-700'}`}>
                      <input
                        type="radio"
                        className="sr-only"
                        name={`att-${r.studentId}`}
                        value={s}
                        checked={current === s}
                        onChange={() => setMarks((m) => ({ ...m, [r.studentId]: s }))}
                      />
                      {LABEL[s]}
                    </label>
                  ))}
                  <input
                    aria-label={`Note for ${r.studentName}`}
                    className="w-44 rounded-lg border border-slate-300 px-2 py-1 text-xs"
                    maxLength={500}
                    placeholder="Note (optional)"
                    value={notes[r.studentId] ?? r.notes ?? ''}
                    onChange={(e) => setNotes((n) => ({ ...n, [r.studentId]: e.target.value }))}
                  />
                </fieldset>
              </li>
            );
          })}
        </ul>
        <Problem error={save.error} />
        {saved && <p role="status" className="text-sm font-semibold text-emerald-800">{saved}</p>}
        <Button type="submit" busy={save.isPending} disabled={!entries.length || save.isPending}>Save attendance</Button>
      </form>
    </Card>
  );
}
