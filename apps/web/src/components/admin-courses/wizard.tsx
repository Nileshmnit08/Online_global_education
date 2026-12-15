'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useAssignableTutors, useCourseChange } from '@/hooks/courseAdmin';
import { EMPTY_FORM, formErrors, payloadOf, type CourseForm, type CourseOptions, type FormErrors } from '@/lib/courseAdmin';
import { words } from '@/lib/discovery';
import { Button, cx } from '../ui';
import { BasicFields, PrerequisiteFields, type SetField } from './form';
import { Problem } from './shared';
import { TutorPicker } from './tutor-picker';

const STEPS = ['Basic information', 'Academic information', 'Tutor', 'Review and save'];

function Review({ form, options }: { form: CourseForm; options: CourseOptions }) {
  const tutors = useAssignableTutors();
  const rows = [
    ['Title', form.title.trim()],
    ['Description', form.description.trim() || 'None yet (needed before publishing)'],
    ['Subject', options.subjects.find((s) => s.id === form.subjectId)?.name ?? '—'],
    ['Level', options.levels.find((l) => l.id === form.educationLevelId)?.name ?? '—'],
    ['Difficulty', words(form.difficultyLevel)],
    ['Duration', `${form.estimatedDurationHours} hours`],
    ['Language', form.languageCode],
    ['Tutor', form.tutorId ? tutors.data?.find((t) => t.id === form.tutorId)?.name ?? 'Assigned' : 'Not assigned'],
    ['Prerequisite courses', String(form.prerequisiteCourseIds.length)],
  ];
  return (
    <div className="md:col-span-2">
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="min-w-0 rounded-lg bg-slate-50 p-2"><dt className="text-xs text-slate-500">{label}</dt><dd className="break-words font-semibold">{value}</dd></div>
        ))}
      </dl>
      <p className="mt-3 text-sm text-slate-600">Saving creates a draft that visitors cannot see. Add modules and lessons next, then publish.</p>
    </div>
  );
}

/** The first steps of a new course. Nothing is stored until the draft is saved. */
export function CourseWizard({ options }: { options: CourseOptions }) {
  const change = useCourseChange();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState<FormErrors>({});
  const set: SetField = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const valid = () => {
    const found = formErrors(form);
    setErrors(found);
    if (Object.keys(found).length) setStep(0);
    return !Object.keys(found).length;
  };
  const save = () => {
    if (valid()) change.mutate({ path: '/admin/courses', body: payloadOf(form) }, { onSuccess: (c) => router.replace(`/admin/courses/${c.id}`) });
  };
  const next = (event: FormEvent) => {
    event.preventDefault();
    if (step === STEPS.length - 1) save();
    else if (valid()) setStep(step + 1);
  };

  return (
    <form onSubmit={next} noValidate>
      <ol aria-label="Steps" className="mb-4 flex flex-wrap gap-2">
        {STEPS.map((name, i) => (
          <li key={name} aria-current={i === step ? 'step' : undefined}
            className={cx('rounded-full border px-3 py-1 text-xs font-semibold', i === step ? 'border-(--accent) bg-(--accent) text-white' : 'border-slate-200 text-slate-600')}>
            {i + 1}. {name}
          </li>
        ))}
      </ol>
      <h2 className="mb-3 text-base font-bold">{STEPS[step]}</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {step === 0 && <BasicFields form={form} set={set} errors={errors} options={options} />}
        {step === 1 && (
          <>
            <PrerequisiteFields form={form} set={set} />
            <p className="text-sm text-slate-600 md:col-span-2">Learning outcomes are written for each lesson, in the curriculum. Choose any courses a learner must complete first.</p>
          </>
        )}
        {step === 2 && <TutorPicker value={form.tutorId} onChange={(id) => set('tutorId', id)} />}
        {step === 3 && <Review form={form} options={options} />}
      </div>
      <div className="mt-4 space-y-2">
        <Problem error={change.error} />
        <div className="flex flex-wrap gap-2">
          {step > 0 && <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>Back</Button>}
          {step < STEPS.length - 1 && <Button type="submit" variant="accent">Next</Button>}
          <Button type={step === STEPS.length - 1 ? 'submit' : 'button'} variant={step === STEPS.length - 1 ? 'accent' : 'outline'} busy={change.isPending}
            onClick={step === STEPS.length - 1 ? undefined : save}>Save draft</Button>
        </div>
      </div>
    </form>
  );
}
