'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Calendar, CheckCircle2, ClipboardList, Clock, Layers, Users } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Problem } from '@/components/admin-courses/shared';
import { useApi } from '@/components/query';
import { Button, buttonClass, Card, cx, ErrorState, LoadingState } from '@/components/ui';
import { api } from '@/lib/api';

interface CourseOption {
  id: string;
  title: string;
  subjectId: string | null;
  status?: string;
  educationLevelName?: string | null;
  eligibleStudentCount?: number;
}

interface Options {
  hasExpertise: boolean;
  subjects: { id: string; name: string }[];
  courses: CourseOption[];
}

interface Student {
  studentId: string;
  name: string;
  studentCode: string | null;
  courses: { courseId: string; title: string; subjectId: string | null }[];
}

const STEPS = [
  'Assignment Type',
  'Subject & Course',
  'Assignment Details',
  'Students & Schedule',
  'Review & Publish',
] as const;

const TYPES = [
  ['WRITTEN_HOMEWORK', 'Written homework'],
  ['MATH_PROBLEM_SOLVING', 'Problem solving'],
  ['DOCUMENT_BASED', 'Document based'],
  ['MULTIPLE_FILE', 'File submission'],
  ['PROJECT_WORK', 'Project work'],
] as const;

const inputCls = 'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm focus:border-violet-600 focus:outline-none';

function toIso(date: string, time: string): string {
  return new Date(`${date}T${time || '23:59'}`).toISOString();
}

export function TutorAssignmentWizard() {
  const options = useApi<Options>('/tutors/me/assignments/options');
  const client = useQueryClient();
  const [retryCount, setRetryCount] = useState(0);
  const [createdDraftId, setCreatedDraftId] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [assignmentMode, setAssignmentMode] = useState<'COURSE' | 'STANDALONE'>('COURSE');
  const [subjectId, setSubjectId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<string>('WRITTEN_HOMEWORK');
  const [maxMarks, setMaxMarks] = useState(100);
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('23:59');
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<{ id: string; published: boolean } | null>(null);

  const students = useApi<{ items: Student[] }>(
    courseId
      ? `/tutors/me/assignments/eligible-students?courseId=${courseId}${searchTerm ? `&search=${encodeURIComponent(searchTerm)}` : ''}`
      : null,
  );

  const allCourses = options.data?.courses ?? [];
  const subjectCourses = useMemo(
    () => allCourses.filter((c) => c.subjectId === subjectId),
    [allCourses, subjectId],
  );
  const subjectName = options.data?.subjects.find((s) => s.id === subjectId)?.name ?? '';
  const course = subjectCourses.find((c) => c.id === courseId);
  const eligible = students.data?.items ?? [];
  const chosen = eligible.filter((s) => selected.includes(s.studentId));
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const dueValid = !!dueDate && new Date(toIso(dueDate, dueTime)) > new Date(toIso(startDate, '00:00'));

  const canNext = [
    assignmentMode === 'COURSE' && allCourses.length > 0,
    !!subjectId && !!courseId,
    title.trim().length >= 3 && Number.isFinite(maxMarks) && maxMarks > 0,
    selected.length > 0 && dueValid,
    true,
  ][step];

  const save = useMutation({
    mutationFn: async (publish: boolean) => {
      const assignmentId =
        createdDraftId ??
        (
          await api<{ id: string }>('/assignments', {
            method: 'POST',
            body: JSON.stringify({
              courseId,
              title: title.trim(),
              instructions: instructions.trim() || undefined,
              description: description.trim() || undefined,
              assignmentType: type,
              maximumMarks: maxMarks,
              startAt: toIso(startDate, '00:00'),
              dueAt: toIso(dueDate, dueTime),
              targets: selected.map((targetId) => ({ targetType: 'STUDENT', targetId })),
            }),
          })
        ).id;
      if (!createdDraftId) setCreatedDraftId(assignmentId);
      if (publish) await api(`/assignments/${assignmentId}/publish`, { method: 'POST' });
      return { id: assignmentId, published: publish };
    },
    onSuccess: (r) => {
      setDone(r);
      void client.invalidateQueries();
    },
  });

  const handleRetryOptions = () => {
    if (options.isFetching || retryCount >= 3) return;
    setRetryCount((c) => c + 1);
    void options.refetch();
  };

  if (options.isError) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Create Assignment</h1>
          <p className="text-sm text-slate-600">
            Create homework, practice activities and assessments for your students.
          </p>
        </div>
        <ErrorState
          message={
            retryCount >= 3
              ? `${options.error.message} Maximum retry attempts reached. Please check your connection or try again later.`
              : options.error.message
          }
          onRetry={retryCount < 3 && !options.isFetching ? handleRetryOptions : undefined}
        />
      </div>
    );
  }
  if (!options.data) {
    return (
      <div className="space-y-5" role="status" aria-label="Loading assignment setup">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Create Assignment</h1>
          <p className="text-sm text-slate-600">
            Create homework, practice activities and assessments for your students.
          </p>
        </div>
        <LoadingState label="Loading assignment setup" />
      </div>
    );
  }

  if (!options.data.hasExpertise) {
    return (
      <Card title="Create Assignment">
        <p className="text-sm text-slate-700" data-testid="no-expertise">
          Your teaching subjects are not configured yet. Set up your teaching services and subjects before creating assignments.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/tutor/courses" className={buttonClass('accent')}>Manage Subjects &amp; Courses</Link>
          <Link href="/tutor/profile/edit" className={buttonClass('outline')}>Update Expertise</Link>
        </div>
      </Card>
    );
  }

  if (done) {
    return (
      <Card title={done.published ? 'Assignment published' : 'Draft saved'}>
        <p className="flex items-center gap-2 text-sm text-slate-700" data-testid="assignment-done">
          <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden />
          {done.published
            ? `“${title}” has been assigned to ${chosen.length} student${chosen.length === 1 ? '' : 's'}.`
            : `“${title}” was saved as a draft. Students cannot see it until published.`}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={`/tutor/assignments/${done.id}`} className={buttonClass('accent')}>View Assignment</Link>
          <Link href="/tutor/assignments" className={buttonClass('outline')}>Back to Assignments</Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Create Assignment</h1>
        <p className="text-sm text-slate-600">
          Create homework, practice activities and assessments for your students.
        </p>
      </div>

      {/* 5-Step Indicator */}
      <ol className="flex flex-wrap gap-2" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li
            key={s}
            aria-current={i === step ? 'step' : undefined}
            className={cx(
              'rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
              i === step
                ? 'bg-violet-600 text-white'
                : i < step
                  ? 'bg-violet-100 text-violet-800'
                  : 'bg-slate-100 text-slate-600',
            )}
          >
            {i + 1}. {s}
          </li>
        ))}
      </ol>

      <Card>
        {/* Step 1: Assignment Type */}
        {step === 0 && (
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-slate-900">Choose Assignment Type</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <button
                type="button"
                onClick={() => setAssignmentMode('COURSE')}
                className={cx(
                  'flex flex-col justify-between rounded-2xl border p-4 text-left transition',
                  assignmentMode === 'COURSE'
                    ? 'border-violet-600 bg-violet-50/70 ring-1 ring-violet-600'
                    : 'border-slate-200 bg-white hover:border-violet-300',
                )}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-semibold text-slate-900">
                      <BookOpen className="h-4 w-4 text-violet-600" /> Course-Based Assignment
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                      {allCourses.length} assigned {allCourses.length === 1 ? 'course' : 'courses'}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-600">
                    Create an assignment for students enrolled in one of your courses.
                  </p>
                </div>
              </button>

              <div
                aria-disabled="true"
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-left opacity-90"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-semibold text-slate-800">
                      <Layers className="h-4 w-4 text-slate-500" /> Standalone Subject Homework
                    </span>
                    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      Awaiting DB Approval
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-600">
                    Create homework for a subject without requiring a course (e.g. Biology – Class 11). Standalone subject homework is being prepared and requires an approved schema migration; you can create course-based assignments in the meantime.
                  </p>
                </div>
              </div>
            </div>

            {allCourses.length === 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                <p className="font-semibold">No courses are currently assigned to you.</p>
                <p className="mt-1 text-xs">
                  Create a course or ask an administrator to assign you to a course before creating a course-based assignment.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href="/tutor/courses/new" className={buttonClass('accent')}>Create a Course</Link>
                  <Link href="/tutor/courses" className={buttonClass('outline')}>View My Courses</Link>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 2: Subject & Course */}
        {step === 1 && (
          <div className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-semibold text-slate-900">1. Choose a subject you teach</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {options.data.subjects.map((s) => {
                  const count = allCourses.filter((c) => c.subjectId === s.id).length;
                  return (
                    <label
                      key={s.id}
                      className={cx(
                        'flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition',
                        subjectId === s.id
                          ? 'border-violet-600 bg-violet-50 font-semibold text-violet-900'
                          : 'border-slate-200 bg-white hover:border-violet-300',
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <input
                          type="radio"
                          name="subject"
                          checked={subjectId === s.id}
                          onChange={() => {
                            setSubjectId(s.id);
                            setCourseId('');
                            setSelected([]);
                          }}
                        />
                        {s.name}
                      </span>
                      <span className="text-xs text-slate-500">
                        {count} {count === 1 ? 'course' : 'courses'}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {subjectId && (
              <div className="space-y-2 border-t border-slate-100 pt-4">
                <p className="text-sm font-semibold text-slate-900">2. Select a course in {subjectName}</p>
                {subjectCourses.length === 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-sm text-amber-950" data-testid="no-courses">
                    <p className="font-semibold">No {subjectName} courses are currently assigned to you.</p>
                    <p className="mt-1 text-xs text-amber-900">
                      Choose another subject with an assigned course, view your courses, or create a new course. Standalone {subjectName} homework is awaiting database migration approval.
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          setSubjectId('');
                          setCourseId('');
                        }}
                      >
                        Choose Another Subject
                      </Button>
                      <Link href="/tutor/courses" className={buttonClass('outline')}>View My Courses</Link>
                      <Link href="/tutor/courses/new" className={buttonClass('accent')}>Create a {subjectName} Course</Link>
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-2">
                    {subjectCourses.map((c) => (
                      <label
                        key={c.id}
                        className={cx(
                          'flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl border p-3.5 text-sm transition',
                          courseId === c.id
                            ? 'border-violet-600 bg-violet-50/70'
                            : 'border-slate-200 bg-white hover:border-violet-300',
                        )}
                      >
                        <span className="flex items-center gap-3">
                          <input
                            type="radio"
                            name="course"
                            checked={courseId === c.id}
                            onChange={() => {
                              setCourseId(c.id);
                              setSelected([]);
                            }}
                          />
                          <span>
                            <span className="block font-semibold text-slate-900">{c.title}</span>
                            <span className="text-xs text-slate-500">
                              {[c.educationLevelName, c.status].filter(Boolean).join(' · ') || 'Assigned course'}
                            </span>
                          </span>
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                          {c.eligibleStudentCount ?? 0} eligible {(c.eligibleStudentCount ?? 0) === 1 ? 'student' : 'students'}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Step 3: Assignment Details */}
        {step === 2 && (
          <div className="grid gap-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <ClipboardList className="h-4 w-4 text-violet-600" /> Assignment Details
            </div>
            <label className="text-sm font-semibold">
              Assignment title *
              <input
                className={cx(inputCls, 'mt-1 font-normal')}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={255}
                placeholder="e.g. Chapter 4: Chemical Reactions"
              />
              {title.trim().length > 0 && title.trim().length < 3 && (
                <span className="mt-1 block text-xs font-normal text-rose-600">Title must be at least 3 characters.</span>
              )}
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold">
                Format / Type
                <select className={cx(inputCls, 'mt-1 font-normal')} value={type} onChange={(e) => setType(e.target.value)}>
                  {TYPES.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                Maximum marks *
                <input
                  type="number"
                  min={1}
                  className={cx(inputCls, 'mt-1 font-normal')}
                  value={maxMarks}
                  onChange={(e) => setMaxMarks(Number(e.target.value))}
                />
              </label>
            </div>
            <label className="text-sm font-semibold">
              Instructions and questions
              <textarea
                rows={5}
                className={cx(inputCls, 'mt-1 py-2 font-normal')}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Write the questions or tasks students must complete."
              />
            </label>
            <label className="text-sm font-semibold">
              Description (optional)
              <textarea
                rows={2}
                className={cx(inputCls, 'mt-1 py-2 font-normal')}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
          </div>
        )}

        {/* Step 4: Students & Schedule */}
        {step === 3 && (
          <div className="space-y-5">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Users className="h-4 w-4 text-violet-600" /> Select Eligible Students ({course?.title})
              </div>
              <label className="block text-sm font-semibold">
                Search students
                <input
                  className={cx(inputCls, 'mt-1 font-normal')}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Name or student code"
                />
              </label>
              {students.isError ? (
                <ErrorState
                  message={students.error.message}
                  onRetry={!students.isFetching ? () => void students.refetch() : undefined}
                />
              ) : !students.data ? (
                <LoadingState label="Loading eligible students" />
              ) : eligible.length === 0 ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" data-testid="no-students">
                  <p className="font-semibold">There are currently no eligible students in this course.</p>
                  <p className="mt-1 text-xs">Check course enrolments in My Students before publishing an assignment.</p>
                </div>
              ) : (
                <>
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() => setSelected(selected.length === eligible.length ? [] : eligible.map((s) => s.studentId))}
                  >
                    {selected.length === eligible.length ? 'Clear selection' : `Select all eligible (${eligible.length})`}
                  </Button>
                  <ul className="max-h-60 space-y-2 overflow-y-auto pr-1" data-testid="eligible-students">
                    {eligible.map((s) => (
                      <li key={s.studentId}>
                        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 hover:border-violet-300">
                          <input
                            type="checkbox"
                            checked={selected.includes(s.studentId)}
                            onChange={(e) =>
                              setSelected(
                                e.target.checked ? [...selected, s.studentId] : selected.filter((x) => x !== s.studentId),
                              )
                            }
                          />
                          <span className="flex-1">
                            <span className="font-medium text-slate-900">{s.name}</span>
                            {s.studentCode && <span className="ml-2 text-xs text-slate-500">{s.studentCode}</span>}
                          </span>
                          <span className="text-xs font-medium text-emerald-700">Enrolled</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs font-medium text-slate-600" aria-live="polite">
                    {selected.length} student{selected.length === 1 ? '' : 's'} selected
                  </p>
                </>
              )}
            </div>

            <div className="border-t border-slate-100 pt-4">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Calendar className="h-4 w-4 text-violet-600" /> Schedule &amp; Deadline
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm font-semibold">
                  Assigned from
                  <input type="date" className={cx(inputCls, 'mt-1 font-normal')} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                </label>
                <label className="text-sm font-semibold">
                  Due date *
                  <input type="date" className={cx(inputCls, 'mt-1 font-normal')} value={dueDate} min={startDate} onChange={(e) => setDueDate(e.target.value)} />
                </label>
                <label className="text-sm font-semibold">
                  Due time
                  <input type="time" className={cx(inputCls, 'mt-1 font-normal')} value={dueTime} onChange={(e) => setDueTime(e.target.value)} />
                </label>
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
                <Clock className="h-3.5 w-3.5" /> Time zone: {timeZone}.
                {!dueValid && dueDate ? <span className="font-semibold text-rose-600"> The due date must be after the assigned date.</span> : null}
              </p>
            </div>
          </div>
        )}

        {/* Step 5: Review & Publish */}
        {step === 4 && (
          <div className="space-y-4" data-testid="assignment-preview">
            <h2 className="text-base font-semibold text-slate-900">Review &amp; Publish</h2>
            <dl className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm sm:grid-cols-[11rem_1fr]">
              <dt className="font-semibold text-slate-600">Mode</dt>
              <dd>Course-Based Assignment</dd>
              <dt className="font-semibold text-slate-600">Subject</dt>
              <dd>{subjectName}</dd>
              <dt className="font-semibold text-slate-600">Course</dt>
              <dd>{course?.title}</dd>
              <dt className="font-semibold text-slate-600">Recipients ({chosen.length})</dt>
              <dd>{chosen.map((s) => s.name).join(', ')}</dd>
              <dt className="font-semibold text-slate-600">Assignment</dt>
              <dd className="font-semibold text-slate-900">{title}</dd>
              <dt className="font-semibold text-slate-600">Maximum Marks</dt>
              <dd>{maxMarks}</dd>
              <dt className="font-semibold text-slate-600">Due</dt>
              <dd>
                {dueDate} {dueTime} ({timeZone})
              </dd>
              <dt className="font-semibold text-slate-600">Instructions</dt>
              <dd className="whitespace-pre-wrap">{instructions || '—'}</dd>
            </dl>
            {save.isError && <Problem error={save.error} />}
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> I confirm this will be visible to the {chosen.length} selected student{chosen.length === 1 ? '' : 's'} once published.
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                type="button"
                busy={save.isPending}
                onClick={() => {
                  if (!save.isPending) save.mutate(false);
                }}
              >
                Save Draft
              </Button>
              <Button
                type="button"
                busy={save.isPending}
                disabled={!confirm || save.isPending}
                onClick={() => {
                  if (!save.isPending) save.mutate(true);
                }}
              >
                Assign Now
              </Button>
              <Link href="/tutor/assignments" className={buttonClass('outline')}>
                Cancel
              </Link>
            </div>
          </div>
        )}
      </Card>

      <div className="flex justify-between">
        <Button variant="outline" type="button" disabled={step === 0} onClick={() => setStep(step - 1)}>
          Back
        </Button>
        {step < STEPS.length - 1 && (
          <Button type="button" disabled={!canNext} onClick={() => setStep(step + 1)}>
            Next
          </Button>
        )}
      </div>
    </div>
  );
}
