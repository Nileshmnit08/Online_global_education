'use client';

import { BookOpen, Calendar, CheckCircle2, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { Query } from '@/components/query';
import { EmptyState, buttonClass } from '@/components/ui';
import { useAssignedTutors } from '@/hooks/account';
import type { StudentAssignedTutor } from '@/lib/account';
import { Avatar } from './StudentProfileCard';

function TutorsSkeleton() {
  return (
    <div role="status" className="grid gap-3 sm:grid-cols-2">
      <span className="sr-only">Loading your tutors…</span>
      {[0, 1].map((i) => (
        <div key={i} className="space-y-3 rounded-xl border border-slate-200 p-4">
          <div className="flex items-center gap-3">
            <div className="size-16 shrink-0 animate-pulse rounded-full bg-blue-50" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-2/3 animate-pulse rounded bg-slate-100" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-slate-100" />
            </div>
          </div>
          <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { dateStyle: 'medium' });
}

function TutorCard({ tutor }: { tutor: StudentAssignedTutor }) {
  return (
    <article className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="space-y-3">
        <div className="flex items-start gap-3">
          <Avatar name={tutor.displayName} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold wrap-anywhere text-slate-900">{tutor.displayName}</h3>
              {tutor.isVerified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                  <CheckCircle2 className="size-3.5" aria-hidden />
                  Verified Tutor
                </span>
              )}
            </div>
            {tutor.headline && <p className="mt-0.5 text-xs wrap-anywhere text-slate-600">{tutor.headline}</p>}
            {tutor.subjects.length > 0 && (
              <p className="mt-1 text-xs font-semibold text-blue-700">{tutor.subjects.join(' • ')}</p>
            )}
          </div>
        </div>

        <div className="space-y-1.5 rounded-lg bg-slate-50 p-3">
          <p className="text-xs font-semibold text-slate-700">
            Associated {tutor.courses.length === 1 ? 'course' : `courses (${tutor.courses.length})`}
          </p>
          <ul className="space-y-1.5">
            {tutor.courses.map((c) => (
              <li key={c.courseId} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <Link
                  href={`/student/courses/${c.courseId}`}
                  className="inline-flex items-center gap-1.5 font-semibold text-slate-800 hover:text-blue-700 hover:underline"
                >
                  <BookOpen className="size-3.5 shrink-0 text-blue-600" aria-hidden />
                  <span className="wrap-anywhere">{c.courseTitle}</span>
                </Link>
                <span className="text-slate-600">
                  {[c.subjectName, c.educationLevelName].filter(Boolean).join(' • ')}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-slate-600">
          <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
            Status: Active
          </span>
          <span className="inline-flex items-center gap-1">
            <Calendar className="size-3.5" aria-hidden />
            Since {formatDate(tutor.associatedAt)}
          </span>
        </div>
        {tutor.publicSlug && (
          <Link href={`/tutors/${encodeURIComponent(tutor.publicSlug)}`} className={buttonClass('outline')}>
            View Tutor Profile
            <ExternalLink className="size-3.5" aria-hidden />
          </Link>
        )}
      </div>
    </article>
  );
}

/** Displays the authenticated student's active assigned tutors derived from course enrolments and teaching assignments. */
export function MyTutorsSection() {
  const tutors = useAssignedTutors();
  return (
    <Query query={tutors} loading={<TutorsSkeleton />}>
      {(list) =>
        list.length ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {list.map((tutor) => (
              <TutorCard key={tutor.tutorId} tutor={tutor} />
            ))}
          </div>
        ) : (
          <EmptyState title="No assigned tutor yet">
            You don&apos;t have an assigned tutor yet. Your tutor information will appear here once you&apos;re connected to a course.
          </EmptyState>
        )
      }
    </Query>
  );
}
