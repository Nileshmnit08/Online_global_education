'use client';

import Link from 'next/link';
import { CalendarCheck, CalendarClock, CalendarX, CheckCircle2, Timer } from 'lucide-react';
import { Card, StatCard, Unavailable, buttonClass } from '@/components/ui';
import { ScheduleFrame } from '@/components/tutor/schedule/shared';

const WHY = 'No class or live-session API exists yet';

/** Class and session figures need class records, which the platform does not have. Nothing is counted or shown as zero. */
export function TutorScheduleDashboard() {
  return (
    <ScheduleFrame title="Class schedule">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Class figures">
        <StatCard label="Today’s classes" value="—" icon={CalendarClock} note={WHY} />
        <StatCard label="Upcoming classes" value="—" icon={CalendarCheck} note={WHY} />
        <StatCard label="Completed classes" value="—" icon={CheckCircle2} note={WHY} />
        <StatCard label="Cancelled classes" value="—" icon={CalendarX} note={WHY} />
        <StatCard label="Teaching hours" value="—" icon={Timer} note={WHY} />
      </div>
      <Card title="Class schedule">
        <Unavailable title="Class scheduling is not connected yet">
          The platform has no class or live-session records, so there are no today’s, upcoming, completed or cancelled classes to list, and no sessions to create, reschedule, cancel or join. The figures above stay blank rather than showing zero, because zero would claim you have no classes. What does work is your availability: the times students can book against.
        </Unavailable>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/tutor/availability" className={buttonClass('primary')}>Manage availability</Link>
          <Link href="/tutor/classes/calendar" className={buttonClass('outline')}>Open calendar</Link>
        </div>
      </Card>
    </ScheduleFrame>
  );
}

const NOTE = 'The platform keeps no class records, so none are invented here.';

export const UpcomingClasses = () => (
  <ScheduleFrame title="Upcoming classes">
    <Unavailable title="No class list is available">{NOTE} Upcoming classes will appear here once the platform provides class records.</Unavailable>
  </ScheduleFrame>
);

export const CompletedClasses = () => (
  <ScheduleFrame title="Class history">
    <Unavailable title="No class history is available">{NOTE} Completed and cancelled classes, with their history, will appear here once the platform provides class records. A class is never counted as completed unless the platform confirms it.</Unavailable>
  </ScheduleFrame>
);

/** A class is opened by id only through the platform; with no class API there is nothing to authorise, so the id is never sent anywhere. */
export function ClassDetails({ manage }: { manage?: boolean }) {
  return (
    <ScheduleFrame title={manage ? 'Manage class' : 'Class details'}>
      <Unavailable title="This class cannot be shown">
        {NOTE} The address was not looked up, and no action such as rescheduling, cancelling or joining is offered, because none can be confirmed by the platform.
      </Unavailable>
      <Link href="/tutor/classes" className="inline-block font-semibold text-(--accent) underline">Back to class schedule</Link>
    </ScheduleFrame>
  );
}
