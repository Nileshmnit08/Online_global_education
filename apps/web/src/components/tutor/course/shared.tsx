'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';
import { ErrorState, LoadingState, Button, cx } from '@/components/ui';
import { useTutorCourses } from '@/hooks/tutor';
import { useCourse } from '@/hooks/course-content';

export const field = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';

export function Labelled({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 text-sm font-semibold">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && !error && <span className="text-xs font-normal text-slate-500">{hint}</span>}
      {error && <span id={`${id}-error`} role="alert" className="text-xs font-semibold text-red-700">{error}</span>}
    </div>
  );
}

/** A destructive action always passes through here. */
export function ConfirmDialog({ title, children, confirm, busy, error, onConfirm, onCancel }: {
  title: string; children: ReactNode; confirm: string; busy: boolean; error?: string; onConfirm: () => void; onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { cancelRef.current?.focus(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl">
        <h2 id="confirm-title" className="text-lg font-bold">{title}</h2>
        <div className="text-sm text-slate-700">{children}</div>
        {error && <p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button ref={cancelRef} type="button" disabled={busy} onClick={onCancel} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold">Cancel</button>
          <Button type="button" busy={busy} onClick={onConfirm} className="bg-red-700 hover:bg-red-800">{busy ? 'Working…' : confirm}</Button>
        </div>
      </div>
    </div>
  );
}

const TABS: [string, string][] = [['', 'Overview'], ['/curriculum', 'Curriculum'], ['/materials', 'Materials'], ['/students', 'Students'], ['/preview', 'Preview']];

/**
 * Every page of a course sits behind this. A course is shown only when it is linked to this tutor, and
 * the API re-checks that on every read and write, so a pasted course id never opens someone else's course.
 */
export function CourseGate({ courseId, children }: { courseId: string; children: ReactNode }) {
  const courses = useTutorCourses();
  const course = useCourse(courseId);
  const pathname = usePathname();
  if (courses.loading) return <LoadingState />;
  if (courses.failed && !courses.rows.length) return <ErrorState message={courses.failed} onRetry={courses.retry} />;
  if (!courses.rows.some((r) => r.courseId === courseId)) {
    return (
      <div role="alert" className="rounded-2xl border border-slate-200 bg-white p-6 text-center">
        <h2 className="text-lg font-bold">This course is not available to you</h2>
        <p className="mt-1 text-sm text-slate-600">It is not one of the courses linked to your teaching profile. Courses of other tutors cannot be opened.</p>
        <Link href="/tutor/courses" className="mt-3 inline-block font-semibold text-(--accent) underline">Back to my courses</Link>
      </div>
    );
  }
  const base = `/tutor/courses/${courseId}`;
  return (
    <div className="space-y-4">
      <div>
        <Link href="/tutor/courses" className="text-sm font-semibold text-(--accent) underline">My courses</Link>
        <h2 className="text-xl font-bold">{course.data?.courseName ?? (course.isError ? 'Course unavailable' : 'Loading course…')}</h2>
      </div>
      <nav aria-label="Course sections" className="-mx-1 flex gap-1 overflow-x-auto px-1">
        {TABS.map(([suffix, label]) => {
          const active = suffix ? pathname.startsWith(base + suffix) : pathname === base;
          return (
            <Link key={label} href={base + suffix} aria-current={active ? 'page' : undefined}
              className={cx('flex min-h-11 shrink-0 items-center rounded-lg px-4 text-sm font-semibold', active ? 'bg-(--accent) text-white' : 'border border-slate-300 bg-white')}>
              {label}
            </Link>
          );
        })}
      </nav>
      {children}
    </div>
  );
}
