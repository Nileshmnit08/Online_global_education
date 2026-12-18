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
import { API_BASE, classBasePath, type ClassDetailItem, dateTimeRange, type StudentOptions, type TutorOptions } from '@/lib/classes';
import { SlotPicker } from './slot-picker';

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
  const ready = !!(courseId && personId && duration && startAt) && (audience === 'student' || !!title.trim());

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
      {audience === 'student' && (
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
            {bookingType === 'GROUP' && (
              <p role="status" className="text-xs text-amber-800">
                Scheduled group class booking is not yet supported by the class booking schema. Select Private One-to-One to book an available tutor slot.
              </p>
            )}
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
            {deliveryFormat === 'OFFLINE' && (
              <p role="status" className="text-xs text-amber-800">
                Offline venue booking requires a configured teaching venue and is not yet available. Select Online to book a virtual classroom slot.
              </p>
            )}
          </fieldset>
        </div>
      )}
      {audience === 'student' && (bookingType !== 'PRIVATE' || deliveryFormat !== 'ONLINE') ? null : (
      <form
        aria-label={heading}
        className="max-w-2xl space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ready || save.isPending) return;
          save.mutate({
            courseId, [personKey]: personId, startAt, durationMinutes: duration,
            ...(title.trim() ? { title: title.trim() } : {}), ...(description.trim() ? { description: description.trim() } : {}),
            ...(audience === 'tutor' && meetingUrl.trim() ? { meetingUrl: meetingUrl.trim() } : {}),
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
          <label className="block text-sm font-semibold">{personLabel}
            <select className={field} value={personId} disabled={!course} onChange={(e) => { setPersonId(e.target.value); setStartAt(''); }}>
              <option value="">Choose a {personLabel.toLowerCase()}</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        </div>
        {course && !people.length && (
          <p className="text-sm text-slate-600">{audience === 'student' ? 'No tutor of this course takes bookings yet.' : 'No student is enrolled in this course.'}</p>
        )}
        {personId && (
          <>
            <label className="block max-w-56 text-sm font-semibold">Duration
              <select className={field} value={duration} onChange={(e) => { setLength(Number(e.target.value)); setStartAt(''); }}>
                {durations.map((d) => <option key={d} value={d}>{d} minutes</option>)}
              </select>
            </label>
            <SlotPicker key={`${courseId}:${personId}:${duration}`} path={`${base}/slots?courseId=${courseId}&${personKey}=${personId}&`} durationMinutes={duration} value={startAt} onChange={setStartAt} />
          </>
        )}
        <label className="block text-sm font-semibold">{audience === 'tutor' ? 'Title' : 'Title (optional)'}
          <input className={field} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="block text-sm font-semibold">Description (optional)
          <textarea className={field} rows={3} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        {audience === 'tutor' && (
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
