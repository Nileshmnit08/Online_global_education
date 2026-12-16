'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAdminCourse, useCourseChange, useCourseOptions } from '@/hooks/courseAdmin';
import { formOf, lessonText, type AdminCourse, type CourseOptions } from '@/lib/courseAdmin';
import { words } from '@/lib/discovery';
import { Button, buttonClass, Card, cx, EmptyState, ErrorState, LoadingState, Table } from '../ui';
import { Query, useApi } from '../query';
import { CurriculumEditor } from './curriculum';
import { EnrolmentRecords } from './enrolments';
import { CourseFields } from './form';
import { ConfirmButton, Problem, StatusBadge } from './shared';
import { CourseWizard } from './wizard';

const back = <Link href="/admin/courses" className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Course Management</Link>;

export function NewCourse() {
  const options = useCourseOptions();
  return (
    <>
      {back}
      <Card title="New course">
        {options.isError ? <ErrorState message={options.error.message} onRetry={() => void options.refetch()} />
          : !options.data ? <LoadingState />
          : <CourseWizard options={options.data} />}
      </Card>
    </>
  );
}

function Publication({ course }: { course: AdminCourse }) {
  const change = useCourseChange();
  const run = (action: string) => change.mutate({ path: `/admin/courses/${course.id}/${action}` });
  const [notes, setNotes] = useState('');
  const inReview = course.version?.status === 'IN_REVIEW';
  const approved = course.version?.status === 'APPROVED';
  const newDraft = course.status === 'PUBLISHED' && course.version?.status !== 'PUBLISHED';
  const lessons = course.modules.flatMap((m) => m.lessons);
  const required = lessons.filter((l) => l.isMandatory !== false).length;

  return (
    <Card title="Publication" action={<StatusBadge status={course.status} />}>
      {course.status !== 'ARCHIVED' && course.issues.length > 0 && (
        <div className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-semibold">Before this can be published:</p>
          <ul className="list-disc pl-5">{course.issues.map((i) => <li key={i}>{i}</li>)}</ul>
        </div>
      )}
      <p className="mb-1 text-sm text-slate-600">{course.enrolled} enrolled {course.enrolled === 1 ? 'learner' : 'learners'}.</p>
      {lessons.length > 0 && (
        <p className="mb-3 text-sm text-slate-600">To complete the course a learner finishes its {required} required {required === 1 ? 'lesson' : 'lessons'} (of {lessons.length}).</p>
      )}
      {inReview && (
        <div className="mb-3 space-y-2 rounded-lg bg-indigo-50 p-3 text-sm text-indigo-900" data-testid="review-panel">
          <p className="font-semibold">Waiting for your review</p>
          <p>Approving does not publish the course. Publishing is a separate step.</p>
          <label className="block font-medium">Feedback for the tutor
            <textarea className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 font-normal" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Required when requesting changes" />
          </label>
          <div className="flex flex-wrap gap-2">
            <ConfirmButton variant="accent" label="Approve" question="Approve this course?" busy={change.isPending}
              onConfirm={() => change.mutate({ path: `/content/${course.version!.id}/approve`, body: { reviewNotes: notes.trim() || undefined } })} />
            <Button variant="outline" busy={change.isPending} disabled={!notes.trim()}
              onClick={() => change.mutate({ path: `/content/${course.version!.id}/reject`, body: { reviewNotes: notes.trim() } })}>
              Request changes
            </Button>
          </div>
        </div>
      )}
      {approved && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900" data-testid="approved-note">Approved. It is not visible to students until you publish it.</p>}
      <div className="flex flex-wrap items-center gap-2">
        {(course.status === 'DRAFT' || newDraft) && !inReview && course.issues.length === 0 && (
          <ConfirmButton variant="accent" label={newDraft ? 'Publish changes' : 'Publish'} question="Make this public?" busy={change.isPending} onConfirm={() => run('publish')} />
        )}
        {course.status === 'PUBLISHED' && <ConfirmButton label="Unpublish" question="Hide from the public?" busy={change.isPending} onConfirm={() => run('unpublish')} />}
        {course.status === 'ARCHIVED'
          ? <ConfirmButton label="Restore" question="Restore as a draft?" busy={change.isPending} onConfirm={() => run('unpublish')} />
          : <ConfirmButton label="Archive" question="Archive this course?" busy={change.isPending} onConfirm={() => run('archive')} />}
        {course.status !== 'ARCHIVED' && course.version?.status === 'DRAFT' && course.issues.length === 0 && (
          <Button variant="outline" busy={change.isPending}
            onClick={() => change.mutate({ path: `/content/${course.version!.id}/submit-review`, body: { contentType: 'VERSION' } })}>
            Submit for review
          </Button>
        )}
        <Link href={`/admin/courses/${course.id}/preview`} className={buttonClass('outline')}>Preview</Link>
        {course.status === 'PUBLISHED' && <Link href={`/courses/${course.id}`} className={buttonClass('outline')}>View public page</Link>}
      </div>
      <div className="mt-2"><Problem error={change.error} /></div>
    </Card>
  );
}

const COURSE_TABS = [
  ['overview', 'Overview'],
  ['curriculum', 'Curriculum'],
  ['tutors', 'Assigned Tutors'],
  ['students', 'Enrolled Students'],
  ['settings', 'Enrollment Settings'],
  ['activity', 'Activity History'],
] as const;

type CourseTab = (typeof COURSE_TABS)[number][0];

function CourseActivity({ courseId }: { courseId: string }) {
  const activity = useApi<{ items: Array<{ id: string; actionType: string; entityType: string; actorUserId: string; createdAt: string }> }>(
    `/admin/courses/${courseId}/activity`,
  );
  return (
    <Card title="Course Activity History">
      <Query query={activity}>
        {(data) =>
          data.items.length ? (
            <Table
              head={['When', 'Action', 'Entity', 'Actor ID']}
              rows={data.items.map((a) => [
                new Date(a.createdAt).toLocaleString(),
                words(a.actionType),
                words(a.entityType),
                a.actorUserId.slice(0, 8),
              ])}
            />
          ) : (
            <EmptyState title="No course activity recorded yet" />
          )
        }
      </Query>
    </Card>
  );
}

function Editor({ course, options }: { course: AdminCourse; options: CourseOptions }) {
  const change = useCourseChange();
  const [saved, setSaved] = useState(false);
  const [tab, setTab] = useState<CourseTab>('overview');
  const readOnly = course.status !== 'DRAFT';

  return (
    <>
      <Publication course={course} />
      <div role="tablist" aria-label="Course sections" className="flex flex-wrap gap-2">
        {COURSE_TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cx(
              'min-h-10 rounded-lg px-3 text-xs font-semibold sm:text-sm',
              tab === id ? 'bg-(--accent) text-white' : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <Card title="Course details">
          {readOnly && <p className="mb-3 text-sm text-slate-600">{words(course.status)} courses are read-only. {course.status === 'PUBLISHED' ? 'Unpublish' : 'Restore'} the course to edit these details.</p>}
          {/* Remounted when the saved values change, so the form never shows stale text. */}
          <CourseFields key={JSON.stringify(formOf(course))} initial={formOf(course)} options={options} courseId={course.id} currentTutor={course.tutors[0]} readOnly={readOnly}
            submitLabel="Save draft" busy={change.isPending} error={change.error}
            onSave={(body) => { setSaved(false); change.mutate({ path: `/admin/courses/${course.id}`, method: 'PUT', body }, { onSuccess: () => setSaved(true) }); }} />
          {saved && <p role="status" className="mt-2 text-sm font-semibold text-green-700">Draft saved.</p>}
        </Card>
      )}

      {tab === 'curriculum' && <CurriculumEditor course={course} />}

      {tab === 'tutors' && (
        <Card title="Assigned Tutors">
          {course.tutors.length ? (
            <Table
              head={['Tutor', 'User ID']}
              rows={course.tutors.map((t) => [t.name, t.id])}
            />
          ) : (
            <EmptyState title="No tutors assigned directly to this course" />
          )}
        </Card>
      )}

      {tab === 'students' && <EnrolmentRecords courseId={course.id} />}

      {tab === 'settings' && (
        <Card title="Enrollment Settings">
          <dl className="grid gap-3 text-sm sm:grid-cols-3">
            <div><dt className="text-xs uppercase text-slate-500">Publication Status</dt><dd className="font-semibold">{words(course.status)}</dd></div>
            <div><dt className="text-xs uppercase text-slate-500">Enrolled Learners</dt><dd className="font-semibold">{course.enrolled}</dd></div>
            <div><dt className="text-xs uppercase text-slate-500">Curriculum Modules</dt><dd className="font-semibold">{course.modules.length}</dd></div>
          </dl>
          <p className="mt-3 text-xs text-slate-500">
            Student enrollment eligibility requires the course to be Published. Archiving preserves all historical enrollments and progress.
          </p>
        </Card>
      )}

      {tab === 'activity' && <CourseActivity courseId={course.id} />}
    </>
  );
}

export function CourseEditor({ courseId }: { courseId: string }) {
  const course = useAdminCourse(courseId);
  const options = useCourseOptions();
  const failed = course.isError ? course : options.isError ? options : null;
  return (
    <>
      {back}
      {failed ? <ErrorState message={failed.error!.message} onRetry={() => void failed.refetch()} />
        : course.data && options.data ? <Editor course={course.data} options={options.data} />
        : <LoadingState label="Loading course" />}
    </>
  );
}

export function CoursePreview({ courseId }: { courseId: string }) {
  const course = useAdminCourse(courseId);
  if (course.isError) return <>{back}<ErrorState message={course.error.message} onRetry={() => void course.refetch()} /></>;
  const c = course.data;
  if (!c) return <>{back}<LoadingState label="Loading preview" /></>;
  return (
    <>
      <Link href={`/admin/courses/${c.id}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-(--accent)">← Back to editing</Link>
      <p role="note" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
        Preview for administrators{c.version ? ` of version ${c.version.number}` : ''}. {c.status === 'PUBLISHED' ? 'The course is public.' : 'The course is not public.'}
      </p>
      <Card>
        <h2 className="break-words text-xl font-bold">{c.title}</h2>
        <p className="text-xs text-slate-500">{[c.category, c.subjectName, c.levelName, words(c.difficultyLevel), c.estimatedDurationHours ? `${c.estimatedDurationHours} hours` : null].filter(Boolean).join(' · ')}</p>
        <p className="mt-3 whitespace-pre-line break-words text-sm">{c.description || 'No description yet.'}</p>
        {c.tutors.length > 0 && <p className="mt-2 text-sm">Tutor: {c.tutors.map((t) => t.name).join(', ')}</p>}
      </Card>
      {!c.modules.length && <EmptyState title="No modules yet" />}
      {c.modules.map((m) => (
        <Card key={m.id} title={m.title}>
          {m.description && <p className="mb-2 whitespace-pre-line break-words text-sm text-slate-600">{m.description}</p>}
          <ul className="space-y-3">
            {m.lessons.map((l) => (
              <li key={l.id} className="border-t border-slate-100 pt-2">
                <p className="text-sm font-semibold">{l.title}</p>
                {l.description && <p className="break-words text-xs text-slate-600">{l.description}</p>}
                <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{lessonText(l) || 'No written content.'}</p>
                {l.learningObjectives.length > 0 && <ul className="list-disc pl-5 text-xs text-slate-600">{l.learningObjectives.map((o) => <li key={o}>{o}</li>)}</ul>}
                {!!l.resources?.length && <p className="break-words text-xs text-slate-600">Resources: {l.resources.map((r) => r.title).join(', ')}</p>}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </>
  );
}
