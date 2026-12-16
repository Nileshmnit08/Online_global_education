'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Problem } from '@/components/admin-courses/shared';
import { useApi } from '@/components/query';
import { Button, buttonClass, Card, cx, ErrorState, LoadingState } from '@/components/ui';
import { api } from '@/lib/api';

interface Options {
  hasExpertise: boolean;
  subjects: { id: string; name: string }[];
  courses: { id: string; title: string; subjectId: string | null }[];
}
interface Student {
  studentId: string;
  name: string;
  studentCode: string | null;
  courses: { courseId: string; title: string; subjectId: string | null }[];
}

const STEPS = ['Subject', 'Course', 'Students', 'Details', 'Deadline', 'Preview & publish'] as const;
const TYPES = [
  ['WRITTEN_HOMEWORK', 'Written homework'],
  ['MATH_PROBLEM_SOLVING', 'Problem solving'],
  ['DOCUMENT_BASED', 'Document based'],
  ['MULTIPLE_FILE', 'File submission'],
  ['PROJECT_WORK', 'Project work'],
] as const;
const inputCls = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';

function toIso(date: string, time: string): string {
  return new Date(`${date}T${time || '23:59'}`).toISOString();
}

export function TutorAssignmentWizard() {
  const options = useApi<Options>('/tutors/me/assignments/options', { refetchOnMount: 'always' });
  const client = useQueryClient();
  const [step, setStep] = useState(0);
  const [subjectId, setSubjectId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  // The list is asked for once typing pauses, not on every keystroke (each ask is a request to the server).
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
    courseId ? `/tutors/me/assignments/eligible-students?courseId=${courseId}${searchTerm ? `&search=${encodeURIComponent(searchTerm)}` : ''}` : null,
  );

  const subjectCourses = useMemo(
    () => (options.data?.courses ?? []).filter((c) => c.subjectId === subjectId),
    [options.data, subjectId],
  );
  const subjectName = options.data?.subjects.find((s) => s.id === subjectId)?.name ?? '';
  const course = subjectCourses.find((c) => c.id === courseId);
  const eligible = students.data?.items ?? [];
  const chosen = eligible.filter((s) => selected.includes(s.studentId));
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const dueValid = !!dueDate && new Date(toIso(dueDate, dueTime)) > new Date(toIso(startDate, '00:00'));
  const canNext = [
    !!subjectId,
    !!courseId,
    selected.length > 0,
    title.trim().length >= 3 && maxMarks > 0,
    dueValid,
    true,
  ][step];

  const save = useMutation({
    mutationFn: async (publish: boolean) => {
      const created = await api<{ id: string }>('/assignments', {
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
      });
      if (publish) await api(`/assignments/${created.id}/publish`, { method: 'POST' });
      return { id: created.id, published: publish };
    },
    onSuccess: (r) => {
      setDone(r);
      void client.invalidateQueries();
    },
  });

  if (options.isError) return <ErrorState message={options.error.message} onRetry={() => void options.refetch()} />;
  if (!options.data) return <LoadingState />;

  if (!options.data.hasExpertise) {
    return (
      <Card title="Create Assignment">
        <p className="text-sm text-slate-700" data-testid="no-expertise">
          You have not added any subject expertise yet, so you cannot assign work. Add the subjects you teach to your profile first.
        </p>
        <Link href="/tutor/profile/edit" className={cx(buttonClass('primary'), 'mt-4 inline-flex')}>Update expertise</Link>
      </Card>
    );
  }

  if (done) {
    return (
      <Card title={done.published ? 'Assignment published' : 'Draft saved'}>
        <p className="flex items-center gap-2 text-sm text-slate-700" data-testid="assignment-done">
          <CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden />
          {done.published ? `“${title}” has been assigned to ${chosen.length} student${chosen.length === 1 ? '' : 's'}.` : `“${title}” was saved as a draft. Nobody can see it yet.`}
        </p>
        <Link href="/tutor/assignments" className={cx(buttonClass('primary'), 'mt-4 inline-flex')}>Back to assignments</Link>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">Create Assignment</h1>
      <ol className="flex flex-wrap gap-2" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined} className={cx('rounded-full px-3 py-1 text-xs font-semibold', i === step ? 'bg-indigo-600 text-white' : i < step ? 'bg-indigo-100 text-indigo-800' : 'bg-slate-100 text-slate-600')}>
            {i + 1}. {s}
          </li>
        ))}
      </ol>

      <Card>
        {step === 0 && (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-semibold">Choose a subject you teach</legend>
            {options.data.subjects.map((s) => (
              <label key={s.id} className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-300 px-3">
                <input type="radio" name="subject" checked={subjectId === s.id} onChange={() => { setSubjectId(s.id); setCourseId(''); setSelected([]); }} /> {s.name}
              </label>
            ))}
          </fieldset>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <p className="text-sm font-semibold">Course-based assignment · {subjectName}</p>
            {subjectCourses.length === 0 ? (
              <p className="text-sm text-slate-600" data-testid="no-courses">You do not teach a course in {subjectName} yet, so there is nobody to assign to.</p>
            ) : (
              <select aria-label="Course" className={inputCls} value={courseId} onChange={(e) => { setCourseId(e.target.value); setSelected([]); }}>
                <option value="">Choose a course</option>
                {subjectCourses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            )}
            <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
              Standalone subject homework (no course) is not available yet: assignments are currently stored against a course. It needs a database change that is awaiting approval.
            </p>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <label className="block text-sm font-semibold">Search students
              <input className={cx(inputCls, 'mt-1 font-normal')} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or student code" />
            </label>
            {students.isError ? <Problem error={students.error} /> : !students.data ? <LoadingState /> : eligible.length === 0 ? (
              <p className="text-sm text-slate-600" data-testid="no-students">No enrolled students found for this course.</p>
            ) : (
              <>
                <Button variant="outline" type="button" onClick={() => setSelected(selected.length === eligible.length ? [] : eligible.map((s) => s.studentId))}>
                  {selected.length === eligible.length ? 'Clear selection' : 'Select all eligible'}
                </Button>
                <ul className="space-y-2" data-testid="eligible-students">
                  {eligible.map((s) => (
                    <li key={s.studentId}>
                      <label className="flex min-h-11 items-center gap-3 rounded-lg border border-slate-300 px-3 py-2">
                        <input type="checkbox" checked={selected.includes(s.studentId)} onChange={(e) => setSelected(e.target.checked ? [...selected, s.studentId] : selected.filter((x) => x !== s.studentId))} />
                        <span className="flex-1"><span className="font-medium">{s.name}</span>{s.studentCode && <span className="ml-2 text-xs text-slate-500">{s.studentCode}</span>}</span>
                        <span className="text-xs text-emerald-700">Enrolled</span>
                      </label>
                    </li>
                  ))}
                </ul>
                <p className="text-sm text-slate-600" aria-live="polite">{selected.length} selected</p>
              </>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="grid gap-3">
            <label className="text-sm font-semibold">Assignment title<input className={cx(inputCls, 'mt-1 font-normal')} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={255} /></label>
            <label className="text-sm font-semibold">Type
              <select className={cx(inputCls, 'mt-1 font-normal')} value={type} onChange={(e) => setType(e.target.value)}>{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </label>
            <label className="text-sm font-semibold">Maximum marks<input type="number" min={1} className={cx(inputCls, 'mt-1 font-normal')} value={maxMarks} onChange={(e) => setMaxMarks(Number(e.target.value))} /></label>
            <label className="text-sm font-semibold">Instructions and questions<textarea rows={6} className={cx(inputCls, 'mt-1 py-2 font-normal')} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Write the questions or tasks students must complete." /></label>
            <label className="text-sm font-semibold">Description (optional)<textarea rows={2} className={cx(inputCls, 'mt-1 py-2 font-normal')} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
          </div>
        )}

        {step === 4 && (
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-semibold">Assigned from<input type="date" className={cx(inputCls, 'mt-1 font-normal')} value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label>
            <label className="text-sm font-semibold">Due date<input type="date" className={cx(inputCls, 'mt-1 font-normal')} value={dueDate} min={startDate} onChange={(e) => setDueDate(e.target.value)} /></label>
            <label className="text-sm font-semibold">Due time<input type="time" className={cx(inputCls, 'mt-1 font-normal')} value={dueTime} onChange={(e) => setDueTime(e.target.value)} /></label>
            <p className="text-xs text-slate-600 sm:col-span-3">Time zone: {timeZone}. {!dueValid && dueDate ? 'The due date must be after the assigned date.' : ''}</p>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-3" data-testid="assignment-preview">
            <dl className="grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
              <dt className="font-semibold">Subject</dt><dd>{subjectName}</dd>
              <dt className="font-semibold">Course</dt><dd>{course?.title}</dd>
              <dt className="font-semibold">Selected students</dt><dd>{chosen.map((s) => s.name).join(', ')}</dd>
              <dt className="font-semibold">Assignment</dt><dd>{title}</dd>
              <dt className="font-semibold">Marks</dt><dd>{maxMarks}</dd>
              <dt className="font-semibold">Due</dt><dd>{dueDate} {dueTime} ({timeZone})</dd>
              <dt className="font-semibold">Instructions</dt><dd className="whitespace-pre-wrap">{instructions || '—'}</dd>
            </dl>
            {save.isError && <Problem error={save.error} />}
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> I confirm this will be visible to the {chosen.length} selected student{chosen.length === 1 ? '' : 's'}.</label>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" type="button" busy={save.isPending} onClick={() => save.mutate(false)}>Save Draft</Button>
              <Button type="button" busy={save.isPending} disabled={!confirm} onClick={() => save.mutate(true)}>Assign Now</Button>
              <Link href="/tutor/assignments" className={buttonClass('outline')}>Cancel</Link>
            </div>
          </div>
        )}
      </Card>

      <div className="flex justify-between">
        <Button variant="outline" type="button" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button>
        {step < STEPS.length - 1 && <Button type="button" disabled={!canNext} onClick={() => setStep(step + 1)}>Next</Button>}
      </div>
    </div>
  );
}
