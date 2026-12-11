'use client';

import React, { useEffect, useState } from 'react';

interface CalculatedSlot {
  startAtUtc: string;
  endAtUtc: string;
  tutorTimezone: string;
  viewerTimezone: string;
  startAtViewer: string;
  endAtViewer: string;
  source: string;
}

interface TutorAvailabilityCalendarProps {
  apiBaseUrl: string;
  accessToken: string;
}

export function TutorAvailabilityCalendar({ apiBaseUrl, accessToken }: TutorAvailabilityCalendarProps) {
  const [view, setView] = useState<'DAY' | 'WEEK' | 'MONTH'>('WEEK');
  const [slots, setSlots] = useState<CalculatedSlot[]>([]);
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveStart, setLeaveStart] = useState('');
  const [leaveEnd, setLeaveEnd] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  async function loadCalendar(selectedView = view) {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const res = await fetch(
      `${apiBaseUrl}/api/v1/tutors/me/availability/calendar?view=${selectedView}&viewerTimezone=${encodeURIComponent(tz)}`,
      { headers: authHeaders },
    );
    if (res.ok) {
      const json = await res.json();
      setSlots(json.data?.availableSlots ?? []);
    }
  }

  useEffect(() => {
    void loadCalendar(view);
  }, [view]);

  async function handleSubmitLeave(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`${apiBaseUrl}/api/v1/tutors/me/leave-requests`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        startDate: leaveStart,
        endDate: leaveEnd,
        leaveReason,
      }),
    });
    setMessage(res.ok ? 'Leave request submitted (PENDING).' : 'Failed to submit leave request.');
    setLeaveReason('');
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Tutor Availability Calendar</h1>
          <p className="text-sm text-slate-600">
            Configure recurring weekly hours, blocked periods, and leave requests.
          </p>
        </div>
        <div className="flex gap-2">
          {(['DAY', 'WEEK', 'MONTH'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${
                view === v ? 'bg-indigo-600 text-white' : 'border border-slate-300 text-slate-700'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </header>

      <div className="grid gap-6 md:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:col-span-2">
          <h2 className="text-lg font-semibold text-slate-900">Available Windows ({view})</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {slots.map((slot, idx) => (
              <li
                key={`${slot.startAtUtc}-${idx}`}
                className="flex items-center justify-between rounded-lg bg-slate-50 p-3"
              >
                <span>
                  {slot.startAtViewer} → {slot.endAtViewer} ({slot.viewerTimezone})
                </span>
                <span className="text-xs text-slate-500">
                  Tutor TZ: {slot.tutorTimezone} · {slot.source}
                </span>
              </li>
            ))}
            {slots.length === 0 && (
              <li className="text-slate-500">No open availability slots in this range.</li>
            )}
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Request Leave</h2>
          <form onSubmit={handleSubmitLeave} className="mt-3 space-y-3">
            <input
              type="date"
              required
              value={leaveStart}
              onChange={(e) => setLeaveStart(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="date"
              required
              value={leaveEnd}
              onChange={(e) => setLeaveEnd(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <textarea
              required
              value={leaveReason}
              onChange={(e) => setLeaveReason(e.target.value)}
              placeholder="Leave reason"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white"
            >
              Submit Leave Request
            </button>
          </form>
          {message && <p className="mt-2 text-xs text-slate-600">{message}</p>}
        </section>
      </div>
    </div>
  );
}
