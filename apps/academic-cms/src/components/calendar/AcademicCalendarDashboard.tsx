import React, { useState } from 'react';

export interface CalendarEventItem {
  id: string;
  eventName: string;
  eventType: 'HOLIDAY' | 'EXAM' | 'CLASS' | 'EVENT' | 'DEADLINE';
  startDatetime: string;
  endDatetime: string;
  isAllDay: boolean;
  visibility: string;
}

export interface AcademicCalendarDashboardProps {
  calendarName: string;
  userTimezone: string;
  currentYearName: string | null;
  upcomingEvents: CalendarEventItem[];
  onPublishCalendar?: () => Promise<void>;
}

export const AcademicCalendarDashboard: React.FC<AcademicCalendarDashboardProps> = ({
  calendarName,
  userTimezone,
  currentYearName,
  upcomingEvents,
  onPublishCalendar,
}) => {
  const [viewMode, setViewMode] = useState<'MONTH' | 'WEEK' | 'AGENDA'>('AGENDA');
  const [filterType, setFilterType] = useState<string>('ALL');

  const formatInUserTz = (iso: string, isAllDay: boolean) => {
    const date = new Date(iso);
    if (isAllDay) {
      return new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'medium',
        timeZone: userTimezone,
      }).format(date);
    }
    return new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: userTimezone,
    }).format(date);
  };

  const visibleEvents = upcomingEvents.filter(
    (e) => filterType === 'ALL' || e.eventType === filterType,
  );

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{calendarName}</h1>
          <p className="text-xs text-slate-600">
            Current Academic Year: <strong>{currentYearName ?? 'Not set'}</strong> · Display Timezone: <strong>{userTimezone}</strong>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(['MONTH', 'WEEK', 'AGENDA'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewMode(mode)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                viewMode === mode ? 'bg-blue-700 text-white' : 'border border-slate-300 text-slate-700'
              }`}
            >
              {mode}
            </button>
          ))}
          {onPublishCalendar && (
            <button
              type="button"
              onClick={onPublishCalendar}
              className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
            >
              Publish Calendar
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <label className="text-xs font-medium text-slate-700">
          Filter Event Type:
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="ml-2 rounded border border-slate-300 px-2 py-1 text-xs"
          >
            <option value="ALL">All Events</option>
            <option value="HOLIDAY">Holidays</option>
            <option value="EXAM">Examinations</option>
            <option value="CLASS">Classes</option>
            <option value="DEADLINE">Deadlines</option>
            <option value="EVENT">General Events</option>
          </select>
        </label>
        <span className="text-xs text-slate-500">Active View: {viewMode}</span>
      </div>

      <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {visibleEvents.map((ev) => (
          <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
            <div>
              <span className="mr-2 rounded bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
                {ev.eventType}
              </span>
              <span className="font-semibold text-slate-900">{ev.eventName}</span>
            </div>
            <div className="text-xs text-slate-600">
              {formatInUserTz(ev.startDatetime, ev.isAllDay)}
              {ev.isAllDay ? ' (All Day)' : ` → ${formatInUserTz(ev.endDatetime, false)}`}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};
