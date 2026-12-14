'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Card, EmptyState, ErrorState, LoadingState, StatCard, Table, Unavailable, buttonClass } from '@/components/ui';
import { BookOpen, ClipboardList, Layers, Paperclip, Users } from 'lucide-react';
import { useContentTree, useCourse, useCourseAssignments, useCourseLearners, usePublishedTree, useVersions } from '@/hooks/course-content';
import { accessLabel, bySequence, editState, fileSize, RESOURCE_LABEL, studentVisible, treeCounts } from '@/lib/course-content';
import { useTutorStudentRecords } from '@/hooks/tutor';
import { COMPLETION_LABEL, studentLabel } from '@/lib/tutor';
import { Labelled, field } from './shared';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'Not recorded');

export function TutorCourseDetails({ courseId }: { courseId: string }) {
  const course = useCourse(courseId);
  const versions = useVersions(courseId);
  const learners = useCourseLearners(courseId);
  const tree = usePublishedTree(courseId);
  if (course.isError) return <ErrorState message={course.error.message} onRetry={() => void course.refetch()} />;
  if (!course.data) return <LoadingState />;
  const c = course.data;
  const state = versions.data ? editState(versions.data) : null;
  const counts = treeCounts(tree.data ?? null);
  const base = `/tutor/courses/${courseId}`;
  return (
    <div className="space-y-4">
      <Card title="Course information">
        <dl className="grid gap-4 sm:grid-cols-2">
          <div><dt className="text-xs text-slate-500">Title</dt><dd className="text-sm font-semibold">{c.courseName}</dd></div>
          <div><dt className="text-xs text-slate-500">Status</dt><dd className="text-sm font-semibold">{c.status}</dd></div>
          <div><dt className="text-xs text-slate-500">Subject</dt><dd className="text-sm font-semibold">{c.subjectName ?? 'Not provided'}</dd></div>
          <div><dt className="text-xs text-slate-500">Academic level</dt><dd className="text-sm font-semibold">{c.educationLevelName ?? 'Not provided'}</dd></div>
          <div><dt className="text-xs text-slate-500">Difficulty</dt><dd className="text-sm font-semibold">{c.difficultyLevel ?? 'Not provided'}</dd></div>
          <div><dt className="text-xs text-slate-500">Course code</dt><dd className="text-sm font-semibold">{c.courseCode ?? 'Not provided'}</dd></div>
          <div className="sm:col-span-2"><dt className="text-xs text-slate-500">Description</dt><dd className="text-sm">{c.shortDescription ?? 'No description'}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-slate-500">The platform stores no thumbnail, category or assigned-tutor name for a course, and tutors cannot edit course details; these are managed by administrators.</p>
      </Card>
      <section aria-label="Course overview" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Layers} label="Modules" value={tree.isError ? '—' : tree.data ? counts.modules : '…'} note="Published version" />
        <StatCard icon={BookOpen} label="Lessons" value={tree.isError ? '—' : tree.data ? counts.lessons : '…'} note="Published version" />
        <StatCard icon={Paperclip} label="Teaching materials" value={tree.isError ? '—' : tree.data ? counts.materials : '…'} note="Attached to lessons" />
        <StatCard icon={Users} label="Enrolled students" value={learners.isError ? '—' : learners.data ? learners.data.learnerCount : '…'} note="Active, in progress or completed" />
      </section>
      <Card title="Content versions">
        {versions.isError ? <ErrorState message={versions.error.message} onRetry={() => void versions.refetch()} /> : !versions.data ? <LoadingState /> : (
          <ul className="space-y-1 text-sm">
            {[...versions.data].sort((a, b) => b.versionNumber - a.versionNumber).map((v) => (
              <li key={v.id}>Version {v.versionNumber} · <strong>{v.status.replace('_', ' ').toLowerCase()}</strong> · created {when(v.createdAt)}{v.publishedAt ? ` · published ${when(v.publishedAt)}` : ''}</li>
            ))}
          </ul>
        )}
        {state?.state === 'DRAFT' && <p className="mt-2 text-xs text-slate-500">A draft is open for editing.</p>}
      </Card>
      <div className="flex flex-wrap gap-2">
        <Link href={`${base}/curriculum`} className={buttonClass('primary')}>Manage curriculum</Link>
        <Link href={`${base}/materials`} className={buttonClass('outline')}>Manage materials</Link>
        <Link href={`${base}/students`} className={buttonClass('outline')}>View students</Link>
        <Link href={`${base}/preview`} className={buttonClass('outline')}>Preview course</Link>
      </div>
    </div>
  );
}

export function EnrolledStudentTable({ courseId }: { courseId: string }) {
  const learners = useCourseLearners(courseId);
  const [q, setQ] = useState('');
  const records = useTutorStudentRecords();
  if (learners.isError) return <ErrorState message={learners.error.message} onRetry={() => void learners.refetch()} />;
  if (!learners.data) return <LoadingState />;
  const record = (studentId: string) => records.data?.find((r) => r.studentId === studentId && r.courseId === courseId);
  const label = (studentId: string) => record(studentId)?.name ?? studentLabel(studentId);
  const needle = q.trim().toLowerCase();
  const rows = learners.data.learners.filter((l) => !needle || label(l.studentId).toLowerCase().includes(needle) || l.studentId.startsWith(needle));
  return (
    <Card title={`Enrolled students (${learners.data.learnerCount})`}>
      {!learners.data.learners.length ? <EmptyState title="No students are enrolled in this course yet" /> : (
        <div className="space-y-3">
          <form role="search" aria-label="Search students" onSubmit={(e) => e.preventDefault()} className="max-w-sm">
            <Labelled id="course-student-search" label="Search by name or student ID"><input id="course-student-search" type="search" className={field} value={q} onChange={(e) => setQ(e.target.value)} /></Labelled>
          </form>
          {rows.length ? (
            <Table
              head={['Student', 'Enrolled', 'Lessons', 'Status', 'Details']}
              rows={rows.map((l) => {
                const r = record(l.studentId);
                return [
                label(l.studentId),
                r ? when(r.enrolledAt) : 'Not available',
                r ? `${r.completedLessons} of ${r.totalLessons}` : 'Not available',
                r ? COMPLETION_LABEL[r.completionStatus] : 'Not available',
                <Link key="v" href={`/tutor/students/${l.studentId}`} className="font-semibold text-(--accent) underline">View student</Link>,
                ];
              })}
            />
          ) : <EmptyState title="No students match this search" />}
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">Tutors see a student&apos;s name, enrolment date and lesson progress on this course, and no contact details. Counts include students who completed the course.</p>
    </Card>
  );
}

/** How a student sees the published course. Read-only: it creates no progress and changes no status. */
export function CoursePreview({ courseId }: { courseId: string }) {
  const course = useCourse(courseId);
  const versions = useVersions(courseId);
  const state = versions.data ? editState(versions.data) : null;
  const published = state?.published ?? null;
  const tree = useContentTree(courseId, published?.id ?? null);
  const assignments = useCourseAssignments(courseId);
  if (versions.isError) return <ErrorState message={versions.error.message} onRetry={() => void versions.refetch()} />;
  if (!versions.data || !course.data) return <LoadingState />;
  if (!published) return <Unavailable title="Nothing to preview yet">Students see only the published version, and this course has none. A draft is not shown to students.</Unavailable>;
  if (tree.isError) return <ErrorState message={tree.error.message} onRetry={() => void tree.refetch()} />;
  if (!tree.data) return <LoadingState />;
  const modules = bySequence(tree.data.modules);
  const published_assignments = (assignments.data ?? []).filter((a) => a.status === 'PUBLISHED');
  return (
    <div className="space-y-4">
      <p role="note" className="rounded-xl bg-purple-50 p-3 text-sm text-purple-900">Preview of published version {published.versionNumber}, as an enrolled student would see it. Nothing here records progress or changes the course. Tutor-only and unscanned materials are hidden. You will not see edits until they are published.</p>
      <Card title={course.data.courseName}>
        <p className="text-sm text-slate-700">{course.data.shortDescription ?? 'No description'}</p>
        <p className="mt-1 text-xs text-slate-500">{[course.data.subjectName, course.data.educationLevelName, course.data.difficultyLevel].filter(Boolean).join(' · ')}</p>
      </Card>
      {modules.length ? (
        <ol className="space-y-3" aria-label="Course contents">
          {modules.map((m, i) => (
            <li key={m.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h3 className="font-bold">Module {i + 1}: {m.title}</h3>
              {m.description && <p className="text-sm text-slate-600">{m.description}</p>}
              <ol className="mt-2 space-y-2">
                {bySequence(m.lessons).map((l, j) => {
                  const visible = (l.resources ?? []).map((r) => r.resource).filter(studentVisible);
                  return (
                    <li key={l.id} className="rounded-xl border border-slate-200 p-3 text-sm">
                      <p className="font-semibold">{j + 1}. {l.title}</p>
                      <p className="text-xs text-slate-500">{l.lessonType.toLowerCase()}{l.durationMinutes ? ` · ${l.durationMinutes} min` : ''}{l.isPreview ? ' · free preview' : ''}</p>
                      {l.learningObjectives.length > 0 && <ul className="mt-1 list-disc pl-5 text-xs text-slate-600">{l.learningObjectives.map((o) => <li key={o}>{o}</li>)}</ul>}
                      {visible.length > 0 && (
                        <ul className="mt-2 space-y-1">
                          {visible.map((r) => <li key={r.id} className="text-xs">{RESOURCE_LABEL[r.resourceType] ?? r.resourceType}: <strong>{r.title}</strong> · {fileSize(r.fileSizeBytes)} · {accessLabel(r.accessLevel)}</li>)}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ol>
            </li>
          ))}
        </ol>
      ) : <EmptyState title="The published version has no modules" />}
      <Card title="Assessments">
        {assignments.isError ? <p className="text-sm text-slate-600">Assessments could not be loaded.</p>
          : published_assignments.length ? <ul className="space-y-1 text-sm">{published_assignments.map((a) => <li key={a.id}><ClipboardList className="mr-1 inline size-4" aria-hidden />{a.title}{a.dueAt ? ` · due ${when(a.dueAt)}` : ''}</li>)}</ul>
          : <p className="text-sm text-slate-600">No published assignments for this course. Answer keys and private notes are never shown here.</p>}
      </Card>
    </div>
  );
}
