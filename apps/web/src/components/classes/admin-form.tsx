'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Problem } from '@/components/admin-courses/shared';
import { Query, useApi } from '@/components/query';
import { field } from '@/components/tutor/course/shared';
import { Button, Card } from '@/components/ui';
import { api } from '@/lib/api';
import { type ClassDetailItem, viewerZone } from '@/lib/classes';

interface CourseItem {
  id: string;
  title: string;
  status: string;
}

interface TutorOption {
  id: string;
  name: string;
}

interface StudentItem {
  id: string;
  name: string | null;
  email: string | null;
}

export function AdminCreateClassForm() {
  const router = useRouter();
  const client = useQueryClient();
  const [courseId, setCourseId] = useState('');
  const [tutorId, setTutorId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('10:00');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');

  const coursesQuery = useApi<{ items?: CourseItem[]; courses?: CourseItem[] }>('/admin/courses?status=PUBLISHED&limit=50');
  const tutorsQuery = useApi<{ tutors?: TutorOption[]; items?: TutorOption[] }>('/admin/courses/tutors');
  const studentsQuery = useApi<{ items: StudentItem[] }>('/admin/students?status=ACTIVE&limit=50');

  const courses = (coursesQuery.data?.items ?? coursesQuery.data?.courses ?? []).filter((c) => c.status === 'PUBLISHED');
  const tutors = tutorsQuery.data?.tutors ?? tutorsQuery.data?.items ?? [];
  const students = studentsQuery.data?.items ?? [];

  const create = useMutation({
    mutationFn: () => {
      const startIso = new Date(`${date}T${time}:00`).toISOString();
      return api<{ id: string }>('/admin/classes', {
        method: 'POST',
        body: JSON.stringify({
          courseId,
          tutorId,
          studentId,
          startAt: startIso,
          durationMinutes,
          timezone: viewerZone(),
          ...(title.trim() ? { title: title.trim() } : {}),
          ...(description.trim() ? { description: description.trim() } : {}),
          ...(meetingUrl.trim() ? { meetingUrl: meetingUrl.trim() } : {}),
        }),
      });
    },
    onSuccess: (created) => {
      void client.invalidateQueries();
      router.replace(`/admin/classes/${created.id}`);
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!courseId || !tutorId || !studentId || !date || !time) return;
    create.mutate();
  };

  return (
    <div className="space-y-4">
      <Link href="/admin/classes" className="text-sm font-semibold text-(--accent) underline">
        ← Back to classes
      </Link>
      <Card title="Schedule new class">
        <Problem error={create.error} />
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold">
            Published Course
            <select className={field} required value={courseId} onChange={(e) => setCourseId(e.target.value)}>
              <option value="">Select course…</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Eligible Tutor
            <select className={field} required value={tutorId} onChange={(e) => setTutorId(e.target.value)}>
              <option value="">Select tutor…</option>
              {tutors.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Enrolled Student
            <select className={field} required value={studentId} onChange={(e) => setStudentId(e.target.value)}>
              <option value="">Select student…</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>{s.name ?? s.email ?? s.id}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Duration (minutes)
            <select className={field} value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))}>
              {[30, 45, 60, 90, 120].map((d) => (
                <option key={d} value={d}>{d} minutes</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold">
            Date
            <input type="date" className={field} required value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="text-xs font-semibold">
            Start Time ({viewerZone()})
            <input type="time" className={field} required value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
          <label className="text-xs font-semibold sm:col-span-2">
            Class Title (optional)
            <input className={field} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="text-xs font-semibold sm:col-span-2">
            Description / Meeting Instructions (optional)
            <textarea className={field} rows={3} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label className="text-xs font-semibold sm:col-span-2">
            Meeting Link (https://, optional)
            <input type="url" className={field} maxLength={500} placeholder="https://" value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} />
          </label>
          <div className="sm:col-span-2">
            <Button type="submit" variant="accent" busy={create.isPending}>
              Schedule class
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

export function AdminEditClassForm({ id }: { id: string }) {
  const query = useApi<ClassDetailItem>(`/admin/classes/${id}`);
  return (
    <div className="space-y-4">
      <Link href={`/admin/classes/${id}`} className="text-sm font-semibold text-(--accent) underline">
        ← Back to class details
      </Link>
      <Query query={query}>
        {(c) => <EditClassInner key={c.id} item={c} />}
      </Query>
    </div>
  );
}

function EditClassInner({ item }: { item: ClassDetailItem }) {
  const router = useRouter();
  const client = useQueryClient();
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description ?? '');
  const [meetingUrl, setMeetingUrl] = useState(item.meetingUrl ?? '');

  const save = useMutation({
    mutationFn: () =>
      api(`/admin/classes/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          meetingUrl: meetingUrl.trim(),
        }),
      }),
    onSuccess: () => {
      void client.invalidateQueries();
      router.replace(`/admin/classes/${item.id}`);
    },
  });

  const readOnly = item.status !== 'SCHEDULED';

  return (
    <Card title={`Edit class: ${item.title}`}>
      <Problem error={save.error} />
      {readOnly && (
        <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          This class is {item.status.toLowerCase()} and cannot be edited.
        </p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!readOnly) save.mutate();
        }}
        className="space-y-3"
      >
        <label className="block text-xs font-semibold">
          Title
          <input className={field} maxLength={200} disabled={readOnly} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="block text-xs font-semibold">
          Description / Instructions
          <textarea className={field} rows={3} maxLength={2000} disabled={readOnly} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label className="block text-xs font-semibold">
          Meeting Link
          <input type="url" className={field} maxLength={500} placeholder="https://" disabled={readOnly} value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} />
        </label>
        {!readOnly && (
          <Button type="submit" variant="accent" busy={save.isPending}>
            Save changes
          </Button>
        )}
      </form>
    </Card>
  );
}
