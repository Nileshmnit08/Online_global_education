'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Problem } from '@/components/admin-courses/shared';
import { field } from '@/components/tutor/course/shared';
import { useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { api } from '@/lib/api';
import { API_BASE, classBasePath, type ClassDetailItem, dateTimeRange, type GroupSessionItem, type StudentOptions, type TutorOptions } from '@/lib/classes';
import { SlotPicker } from './slot-picker';

function GroupSessionsDiscovery({
  base,
  basePath,
  deliveryFormat,
}: {
  base: string;
  basePath: string;
  deliveryFormat: 'ONLINE' | 'OFFLINE';
}) {
  const router = useRouter();
  const client = useQueryClient();
  const sessions = useApi<{ items: GroupSessionItem[] }>(
    `${base}/group-sessions?deliveryFormat=${deliveryFormat}`,
  );
  const join = useMutation({
    mutationFn: (id: string) =>
      api<ClassDetailItem>(`${base}/group-sessions/${id}/join`, { method: 'POST' }),
    onSuccess: (joined) => {
      void client.invalidateQueries();
      router.push(`${basePath}/${joined.id}`);
    },
  });

  if (sessions.isError) return <ErrorState message={sessions.error.message} onRetry={() => void sessions.refetch()} />;
  if (!sessions.data) return <LoadingState />;
  if (!sessions.data.items.length) {
    return (
      <EmptyState title={`No ${deliveryFormat.toLowerCase()} group classes available`}>
        No upcoming scheduled {deliveryFormat.toLowerCase()} group sessions were found for your enrolled courses.
      </EmptyState>
    );
  }

  return (
    <div className="space-y-3" aria-label="Available scheduled group classes">
      <Problem error={join.error} />
      {sessions.data.items.map((session) => (
        <div
          key={session.id}
          className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-slate-900">{session.title}</p>
              <span className="rounded-full bg-purple-50 px-2.5 py-0.5 text-xs font-medium text-purple-700">
                Group · {session.deliveryFormat === 'OFFLINE' ? 'Offline' : 'Online'}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                {session.seatsAvailable} of {session.maxCapacity} seats left
              </span>
            </div>
            <p className="text-xs text-slate-600">
              {session.courseTitle ?? 'Course'} · Tutor: {session.tutor.name} · {dateTimeRange(session.startAt, session.endAt)}
            </p>
            {session.deliveryFormat === 'OFFLINE' && session.venueName && (
              <p className="text-xs text-slate-700">
                Venue: {session.venueName}{session.venueAddress ? ` — ${session.venueAddress}` : ''}
              </p>
            )}
          </div>
          <Button
            type="button"
            busy={join.isPending && join.variables === session.id}
            disabled={join.isPending || session.alreadyJoined || session.seatsAvailable <= 0}
            onClick={() => join.mutate(session.id)}
          >
            {session.alreadyJoined ? 'Joined' : session.seatsAvailable <= 0 ? 'Full' : 'Join group class'}
          </Button>
        </div>
      ))}
    </div>
  );
}

/** A student books a free slot with a tutor; a tutor places a class for one of their students in their own free time. */
export function BookClass({ audience }: { audience: 'student' | 'tutor' }) {
  const pathname = usePathname();
  const basePath = classBasePath(audience, pathname);
  const base = API_BASE[audience];
  const options = useApi<StudentOptions & TutorOptions>(`${base}/options`);
  const router = useRouter();
  const client = useQueryClient();
  const [bookingType, setBookingType] = useState<'PRIVATE' | 'GROUP'>('PRIVATE');
  const [deliveryFormat, setDeliveryFormat] = useState<'ONLINE' | 'OFFLINE'>('ONLINE');
  const [maxCapacity, setMaxCapacity] = useState(10);
  const [venueName, setVenueName] = useState('');
  const [venueAddress, setVenueAddress] = useState('');
  const [venueInstructions, setVenueInstructions] = useState('');
  const [courseId, setCourseId] = useState('');
  const [personId, setPersonId] = useState('');
  const [length, setLength] = useState(0);
  const [startAt, setStartAt] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api<ClassDetailItem>(base, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (made) => { void client.invalidateQueries(); router.push(`${basePath}/${made.id}`); },
    onError: () => { setStartAt(''); void client.invalidateQueries(); },
  });

  const heading = audience === 'student' ? 'Book a class' : 'Create a class';
  if (options.isError) return <ErrorState message={options.error.message} onRetry={() => void options.refetch()} />;
  if (!options.data) return <LoadingState />;

  const courses = options.data.courses;
  const course = courses.find((c) => c.courseId === courseId);
  const tutors = audience === 'student' ? (course as StudentOptions['courses'][number] | undefined)?.tutors ?? [] : [];
  const students = audience === 'tutor' ? (course as TutorOptions['courses'][number] | undefined)?.students ?? [] : [];
  const people = audience === 'student' ? tutors.map((t) => ({ id: t.tutorId, name: t.name })) : students.map((s) => ({ id: s.studentId, name: s.name }));
  const durations = audience === 'student' ? tutors.find((t) => t.tutorId === personId)?.durations ?? [] : options.data.durations;
  const duration = durations.includes(length) ? length : durations.includes(60) ? 60 : durations[0];
  const personKey = audience === 'student' ? 'tutorId' : 'studentId';
  const personLabel = audience === 'student' ? 'Tutor' : 'Student';
  const needsPerson = audience === 'student' || bookingType === 'PRIVATE';
  const needsVenue = deliveryFormat === 'OFFLINE';
  const venueReady = !needsVenue || (!!venueName.trim() && !!venueAddress.trim());
  const ready = !!(courseId && (!needsPerson || personId) && duration && startAt && venueReady) && (audience === 'student' || !!title.trim());

  if (!courses.length) {
    return (
      <Card title={heading}>
        <EmptyState title={audience === 'student' ? 'No courses to book classes for' : 'No assigned courses'}>
          {audience === 'student' ? 'Classes can be booked for courses you are enrolled in.' : 'Classes can be created once a course is assigned to you.'}
        </EmptyState>
      </Card>
    );
  }

  return (
    <Card title={heading} action={<Link href={basePath} className="text-sm font-semibold text-(--accent) underline">Back to my classes</Link>}>
      <div className="mb-5 grid gap-3 sm:grid-cols-2">
        <fieldset className="space-y-1.5 rounded-xl border border-slate-200 p-3">
          <legend className="px-1 text-xs font-semibold text-slate-600">Booking type</legend>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant={bookingType === 'PRIVATE' ? 'accent' : 'outline'} onClick={() => setBookingType('PRIVATE')}>
              Private One-to-One
            </Button>
            <Button type="button" variant={bookingType === 'GROUP' ? 'accent' : 'outline'} onClick={() => setBookingType('GROUP')}>
              Scheduled Group Class
            </Button>
          </div>
        </fieldset>
        <fieldset className="space-y-1.5 rounded-xl border border-slate-200 p-3">
          <legend className="px-1 text-xs font-semibold text-slate-600">Delivery format</legend>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant={deliveryFormat === 'ONLINE' ? 'accent' : 'outline'} onClick={() => setDeliveryFormat('ONLINE')}>
              Online
            </Button>
            <Button type="button" variant={deliveryFormat === 'OFFLINE' ? 'accent' : 'outline'} onClick={() => setDeliveryFormat('OFFLINE')}>
              Offline
            </Button>
          </div>
        </fieldset>
      </div>
      {audience === 'student' && bookingType === 'GROUP' ? (
        <GroupSessionsDiscovery base={base} basePath={basePath} deliveryFormat={deliveryFormat} />
      ) : (
      <form
        aria-label={heading}
        className="max-w-2xl space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready || save.isPending) return;
          save.mutate({
            courseId,
            ...(personId ? { [personKey]: personId } : {}),
            bookingType,
            deliveryFormat,
            ...(bookingType === 'GROUP' ? { maxCapacity } : {}),
            ...(deliveryFormat === 'OFFLINE'
              ? {
                  venueName: venueName.trim(),
                  venueAddress: venueAddress.trim(),
                  ...(venueInstructions.trim() ? { venueInstructions: venueInstructions.trim() } : {}),
                }
              : {}),
            startAt,
            durationMinutes: duration,
            ...(title.trim() ? { title: title.trim() } : {}),
            ...(description.trim() ? { description: description.trim() } : {}),
            ...(audience === 'tutor' && deliveryFormat === 'ONLINE' && meetingUrl.trim() ? { meetingUrl: meetingUrl.trim() } : {}),
          });
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-semibold">Course
            <select className={field} value={courseId} onChange={(e) => { setCourseId(e.target.value); setPersonId(''); setStartAt(''); }}>
              <option value="">Choose a course</option>
              {courses.map((c) => <option key={c.courseId} value={c.courseId}>{c.title}</option>)}
            </select>
          </label>
          <label className="block text-sm font-semibold">{personLabel}{!needsPerson ? ' (optional)' : ''}
            <select className={field} value={personId} disabled={!course} onChange={(e) => { setPersonId(e.target.value); setStartAt(''); }}>
              <option value="">{needsPerson ? `Choose a ${personLabel.toLowerCase()}` : 'Open to all enrolled students'}</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        </div>
        {audience === 'tutor' && bookingType === 'GROUP' && (
          <label className="block max-w-56 text-sm font-semibold">Max seats
            <input className={field} type="number" min={2} max={500} value={maxCapacity} onChange={(e) => setMaxCapacity(Math.max(2, Number(e.target.value) || 2))} />
          </label>
        )}
        {deliveryFormat === 'OFFLINE' && (
          <div className="space-y-3 rounded-xl border border-slate-200 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Physical Teaching Venue</p>
            <label className="block text-sm font-semibold">Venue name
              <input className={field} maxLength={200} placeholder="e.g. Room 204, Central Learning Hub" value={venueName} onChange={(e) => setVenueName(e.target.value)} />
            </label>
            <label className="block text-sm font-semibold">Venue address
              <input className={field} maxLength={1000} placeholder="Full street address & city" value={venueAddress} onChange={(e) => setVenueAddress(e.target.value)} />
            </label>
            <label className="block text-sm font-semibold">Arrival instructions (optional)
              <input className={field} maxLength={1000} placeholder="Floor, gate code, or check-in desk" value={venueInstructions} onChange={(e) => setVenueInstructions(e.target.value)} />
            </label>
          </div>
        )}
        {course && needsPerson && !people.length && (
          <p className="text-sm text-slate-600">{audience === 'student' ? 'No tutor of this course takes bookings yet.' : 'No student is enrolled in this course.'}</p>
        )}
        {(personId || (audience === 'tutor' && bookingType === 'GROUP' && courseId)) && (
          <>
            <label className="block max-w-56 text-sm font-semibold">Duration
              <select className={field} value={duration} onChange={(e) => { setLength(Number(e.target.value)); setStartAt(''); }}>
                {durations.map((d) => <option key={d} value={d}>{d} minutes</option>)}
              </select>
            </label>
            <SlotPicker key={`${courseId}:${personId || 'group'}:${duration}`} path={`${base}/slots?courseId=${courseId}${personId ? `&${personKey}=${personId}` : ''}&`} durationMinutes={duration} value={startAt} onChange={setStartAt} />
          </>
        )}
        <label className="block text-sm font-semibold">{audience === 'tutor' ? 'Title' : 'Title (optional)'}
          <input className={field} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="block text-sm font-semibold">Description (optional)
          <textarea className={field} rows={3} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        {audience === 'tutor' && deliveryFormat === 'ONLINE' && (
          <div>
            <label className="block text-sm font-semibold">Meeting link (optional)
              <input className={field} type="url" inputMode="url" maxLength={500} placeholder="https://" aria-describedby="meeting-hint" value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} />
            </label>
            <p id="meeting-hint" className="text-xs text-slate-600">From your own meeting tool. Only you and the student see it.</p>
          </div>
        )}
        {startAt && (
          <p className="rounded-lg border border-slate-200 p-3 text-sm" role="status">
            {people.find((p) => p.id === personId)?.name} · {course?.title} · {dateTimeRange(startAt, new Date(Date.parse(startAt) + duration * 60_000).toISOString())}
          </p>
        )}
        <Problem error={save.error} />
        <Button type="submit" busy={save.isPending} disabled={!ready || save.isPending}>{audience === 'student' ? 'Confirm booking' : 'Create class'}</Button>
      </form>
      )}
    </Card>
  );
}
