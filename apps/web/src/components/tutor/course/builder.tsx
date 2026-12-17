'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Problem } from '@/components/admin-courses/shared';
import { useApi } from '@/components/query';
import { Button, buttonClass, Card, cx, ErrorState, LoadingState } from '@/components/ui';
import { api } from '@/lib/api';
import { AiAssistant } from './ai/assistant';
import type { DraftModule } from './ai/helpers';
import { evaluateCourseReadiness } from './readiness';

interface ExpertiseItem {
  id: string;
  subjectId: string;
  subjectName: string;
  educationLevelId: string | null;
  educationLevelName: string | null;
  experienceYears: number;
  expertiseDescription: string | null;
}

interface TutorCourseOptions {
  hasProfile: boolean;
  hasExpertise: boolean;
  expertise: ExpertiseItem[];
  educationLevels: { id: string; name: string }[];
  languages: string[];
}


const STEPS = [
  '1. Select Expertise',
  '2. Course Information',
  '3. Learning Outcomes',
  '4. Curriculum Builder',
  '5. Teaching Resources',
  '6. Assessments',
  '7. Preview & Save',
] as const;

const inputCls = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm';

export function TutorCourseBuilder() {
  const options = useApi<TutorCourseOptions>('/tutors/me/courses/options');
  const client = useQueryClient();

  const [step, setStep] = useState(0);
  const [selectedExpertiseId, setSelectedExpertiseId] = useState('');
  const [title, setTitle] = useState('');
  const [educationLevelId, setEducationLevelId] = useState('');
  const [languageCode, setLanguageCode] = useState('en');
  const [difficultyLevel, setDifficultyLevel] = useState('BEGINNER');
  const [estimatedDurationHours, setEstimatedDurationHours] = useState(6);
  const [description, setDescription] = useState('');
  const [outcomes, setOutcomes] = useState<string[]>(['']);
  const [modules, setModules] = useState<DraftModule[]>([
    { title: 'Module 1: Foundations', description: '', lessons: [{ title: 'Introduction & Overview', summary: '', durationMinutes: 20 }] },
  ]);
  const [questionSets, setQuestionSets] = useState<string[]>([]);
  const [savedCourse, setSavedCourse] = useState<{ courseId: string; status: string } | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState('');

  const selectedExpertise =
    options.data?.expertise.find((e) => e.id === selectedExpertiseId) ?? options.data?.expertise[0] ?? null;

  const effectiveEducationLevelId = educationLevelId || selectedExpertise?.educationLevelId || '';
  const readiness = evaluateCourseReadiness({
    subjectId: selectedExpertise?.subjectId,
    educationLevelId: effectiveEducationLevelId,
    title,
    description,
    outcomes,
    modules,
  });

  const saveDraft = useMutation({
    mutationFn: () => {
      if (!selectedExpertise) throw new Error('Select a subject from your expertise first.');
      return api<{ courseId: string; versionId: string; title: string; status: string }>('/tutors/me/courses', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          subjectId: selectedExpertise.subjectId,
          educationLevelId: educationLevelId || selectedExpertise.educationLevelId || undefined,
          description: description.trim() || undefined,
          difficultyLevel,
          languageCode: languageCode || options.data?.languages[0] || 'en',
          estimatedDurationHours,
          learningOutcomes: outcomes.map((o) => o.trim()).filter(Boolean),
          modules: modules.map((m) => ({
            title: m.title.trim(),
            description: m.description.trim() || undefined,
            lessons: m.lessons.map((l) => ({
              title: l.title.trim(),
              summary: l.summary.trim() || undefined,
              durationMinutes: l.durationMinutes,
            })),
          })),
        }),
      });
    },
    onSuccess: (res) => {
      setSavedCourse({ courseId: res.courseId, status: res.status });
      void client.invalidateQueries();
    },
  });

  const submitForApproval = useMutation({
    mutationFn: async () => {
      const created = savedCourse ?? (await saveDraft.mutateAsync());
      return api<{ submitted: true; status: string }>(`/tutors/me/courses/${created.courseId}/submit`, {
        method: 'POST',
        body: JSON.stringify({ notes: 'Submitted by tutor via Course Builder.' }),
      });
    },
    onSuccess: (res) => {
      setSavedCourse((prev) => (prev ? { ...prev, status: res.status } : null));
      setSubmittedMessage('Course submitted for administrator approval.');
      void client.invalidateQueries();
    },
  });

  if (options.isError) return <ErrorState message={options.error.message} onRetry={() => void options.refetch()} />;
  if (!options.data) return <LoadingState label="Loading your teaching expertise" />;

  if (!options.data.hasExpertise) {
    return (
      <div className="space-y-4">
        <Link href="/tutor/courses" className="inline-block text-sm font-semibold text-(--accent) underline">← Back to My Courses</Link>
        <Card title="Add your teaching expertise first">
          <p className="text-sm text-slate-700">
            Courses must match a subject in your declared teaching expertise. Complete your teaching profile before creating your first course.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/tutor/profile/edit" className={buttonClass('accent')}>Update Teaching Expertise</Link>
            <Link href="/tutor/courses" className={buttonClass('outline')}>Back to My Courses</Link>
          </div>
        </Card>
      </div>
    );
  }

  const moveModule = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= modules.length) return;
    const copy = [...modules];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setModules(copy);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/tutor/courses" className="text-sm font-semibold text-(--accent) underline">← Back to My Courses</Link>
          <h1 className="mt-1 text-xl font-bold text-slate-900">Create New Course</h1>
        </div>
        {savedCourse && (
          <span className="rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900">
            Saved ({savedCourse.status})
          </span>
        )}
      </div>

      <nav aria-label="Course builder steps" className="flex gap-1.5 overflow-x-auto pb-1">
        {STEPS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => setStep(idx)}
            aria-current={step === idx ? 'step' : undefined}
            className={cx(
              'shrink-0 rounded-lg border px-3 py-2 text-xs font-semibold',
              step === idx ? 'border-(--accent) bg-(--accent) text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
            )}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {step === 0 && (
            <Card title="Step 1 — Select Your Expertise">
              <p className="mb-3 text-sm text-slate-600">
                Choose the declared expertise area this course belongs to. Only subjects on your verified/declared profile are available.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {options.data.expertise.map((exp) => {
                  const active = (selectedExpertise?.id ?? '') === exp.id;
                  return (
                    <button
                      key={exp.id}
                      type="button"
                      onClick={() => {
                        setSelectedExpertiseId(exp.id);
                        if (exp.educationLevelId && !educationLevelId) setEducationLevelId(exp.educationLevelId);
                      }}
                      className={cx(
                        'rounded-xl border p-3 text-start transition-colors',
                        active ? 'border-(--accent) bg-(--accent-soft)' : 'border-slate-200 bg-white hover:bg-slate-50',
                      )}
                    >
                      <p className="font-bold text-slate-900">{exp.subjectName}</p>
                      <p className="text-xs text-slate-600">
                        {[exp.educationLevelName, `${exp.experienceYears} yrs experience`].filter(Boolean).join(' · ')}
                      </p>
                    </button>
                  );
                })}
              </div>
            </Card>
          )}

          {step === 1 && (
            <Card title="Step 2 — Course Information">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-semibold sm:col-span-2">Course title *
                  <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. IGCSE Algebra Foundations" />
                </label>
                <div>
                  <span className="block text-sm font-semibold">Subject</span>
                  <p className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-800">{selectedExpertise?.subjectName}</p>
                </div>
                <label className="text-sm font-semibold">Education level
                  <select className={inputCls} value={educationLevelId || selectedExpertise?.educationLevelId || ''} onChange={(e) => setEducationLevelId(e.target.value)}>
                    <option value="">Select level</option>
                    {options.data.educationLevels.map((lvl) => <option key={lvl.id} value={lvl.id}>{lvl.name}</option>)}
                  </select>
                </label>
                <label className="text-sm font-semibold">Difficulty
                  <select className={inputCls} value={difficultyLevel} onChange={(e) => setDifficultyLevel(e.target.value)}>
                    <option value="BEGINNER">Beginner</option>
                    <option value="INTERMEDIATE">Intermediate</option>
                    <option value="ADVANCED">Advanced</option>
                  </select>
                </label>
                <label className="text-sm font-semibold">Estimated duration (hours)
                  <input type="number" min={1} max={500} className={inputCls} value={estimatedDurationHours} onChange={(e) => setEstimatedDurationHours(Number(e.target.value) || 1)} />
                </label>
                <label className="text-sm font-semibold">Course language
                  <input className={inputCls} value={languageCode} onChange={(e) => setLanguageCode(e.target.value)} placeholder="en" />
                </label>
                <label className="text-sm font-semibold sm:col-span-2">Description (min 20 chars for submission)
                  <textarea rows={4} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe what students will learn and achieve…" />
                </label>
              </div>
            </Card>
          )}

          {step === 2 && (
            <Card title="Step 3 — Learning Outcomes">
              <div className="space-y-2">
                {outcomes.map((o, i) => (
                  <div key={i} className="flex gap-2">
                    <input
                      className={inputCls}
                      value={o}
                      onChange={(e) => setOutcomes(outcomes.map((x, idx) => (idx === i ? e.target.value : x)))}
                      placeholder={`Learning outcome ${i + 1}`}
                    />
                    {outcomes.length > 1 && (
                      <Button variant="outline" onClick={() => setOutcomes(outcomes.filter((_, idx) => idx !== i))}>
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    )}
                  </div>
                ))}
                <Button variant="outline" onClick={() => setOutcomes([...outcomes, ''])}>
                  <Plus className="size-4" aria-hidden /> Add learning outcome
                </Button>
              </div>
            </Card>
          )}

          {step === 3 && (
            <Card title="Step 4 — Curriculum Builder">
              <div className="space-y-4">
                {modules.map((mod, mIdx) => (
                  <div key={mIdx} className="space-y-2 rounded-xl border border-slate-200 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        aria-label={`Module ${mIdx + 1} title`}
                        className={cx(inputCls, 'flex-1 font-semibold')}
                        value={mod.title}
                        onChange={(e) => setModules(modules.map((m, i) => (i === mIdx ? { ...m, title: e.target.value } : m)))}
                      />
                      <Button variant="outline" aria-label="Move module up" onClick={() => moveModule(mIdx, -1)}><ArrowUp className="size-4" /></Button>
                      <Button variant="outline" aria-label="Move module down" onClick={() => moveModule(mIdx, 1)}><ArrowDown className="size-4" /></Button>
                      {modules.length > 1 && (
                        <Button variant="outline" aria-label="Delete module" onClick={() => setModules(modules.filter((_, i) => i !== mIdx))}><Trash2 className="size-4" /></Button>
                      )}
                    </div>
                    <div className="space-y-2 ps-3">
                      {mod.lessons.map((les, lIdx) => (
                        <div key={lIdx} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_auto]">
                          <input
                            aria-label={`Lesson ${lIdx + 1} title`}
                            className={inputCls}
                            value={les.title}
                            onChange={(e) => setModules(modules.map((m, i) => (i === mIdx ? { ...m, lessons: m.lessons.map((l, j) => (j === lIdx ? { ...l, title: e.target.value } : l)) } : m)))}
                          />
                          <input
                            type="number"
                            min={1}
                            aria-label={`Lesson ${lIdx + 1} minutes`}
                            className={inputCls}
                            value={les.durationMinutes}
                            onChange={(e) => setModules(modules.map((m, i) => (i === mIdx ? { ...m, lessons: m.lessons.map((l, j) => (j === lIdx ? { ...l, durationMinutes: Number(e.target.value) || 10 } : l)) } : m)))}
                          />
                          <textarea
                            aria-label={`Lesson ${lIdx + 1} content`}
                            placeholder="What this lesson teaches (required before you can submit)"
                            rows={2}
                            className="col-span-full rounded-lg border border-slate-300 bg-white p-2 text-sm"
                            value={les.summary}
                            onChange={(e) => setModules(modules.map((m, i) => (i === mIdx ? { ...m, lessons: m.lessons.map((l, j) => (j === lIdx ? { ...l, summary: e.target.value } : l)) } : m)))}
                          />
                          {mod.lessons.length > 1 && (
                            <Button variant="outline" aria-label="Delete lesson" onClick={() => setModules(modules.map((m, i) => (i === mIdx ? { ...m, lessons: m.lessons.filter((_, j) => j !== lIdx) } : m)))}>
                              <Trash2 className="size-4" />
                            </Button>
                          )}
                        </div>
                      ))}
                      <Button variant="outline" onClick={() => setModules(modules.map((m, i) => (i === mIdx ? { ...m, lessons: [...m.lessons, { title: `Lesson ${m.lessons.length + 1}`, summary: '', durationMinutes: 15 }] } : m)))}>
                        <Plus className="size-4" aria-hidden /> Add Lesson
                      </Button>
                    </div>
                  </div>
                ))}
                <Button variant="outline" onClick={() => setModules([...modules, { title: `Module ${modules.length + 1}`, description: '', lessons: [{ title: 'Lesson 1', summary: '', durationMinutes: 15 }] }])}>
                  <Plus className="size-4" aria-hidden /> Add Module
                </Button>
              </div>
            </Card>
          )}

          {step === 4 && (
            <Card title="Step 5 — Teaching Resources">
              <p className="text-sm text-slate-700">
                Save your course draft first, then attach verified PDFs, presentations, documents, or external video links to individual lessons from the course materials workspace.
              </p>
              {savedCourse && (
                <div className="mt-3">
                  <Link href={`/tutor/courses/${savedCourse.courseId}/materials`} className={buttonClass('outline')}>Open Course Materials</Link>
                </div>
              )}
            </Card>
          )}

          {step === 5 && (
            <Card title="Step 6 — Assessments">
              <p className="text-sm text-slate-700">
                Quizzes, assignments, and practice questions use the existing Assessment & Assignment modules once your draft course is saved.
              </p>
              {questionSets.length > 0 && (
                <div className="mt-3 space-y-2" data-testid="question-drafts">
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                    Practice questions you accepted from the AI assistant. They are kept here for your review and are <strong>not saved</strong> with the course. Copy what you want to use into the Assessment module.
                  </p>
                  {questionSets.map((q, i) => (
                    <pre key={i} className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800">{q}</pre>
                  ))}
                </div>
              )}
            </Card>
          )}

          {step === 6 && (
            <Card title="Step 7 — Preview, Save Draft & Submit for Approval">
              <div className="space-y-3 text-sm">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-xs font-bold uppercase text-slate-500">{selectedExpertise?.subjectName} · {difficultyLevel}</p>
                  <h3 className="text-lg font-bold text-slate-900">{title || 'Untitled Course'}</h3>
                  <p className="mt-1 text-slate-700">{description || 'No description entered yet.'}</p>
                  <p className="mt-2 text-xs text-slate-600">{modules.length} module(s) · {modules.reduce((n, m) => n + m.lessons.length, 0)} lesson(s)</p>
                </div>

                {!readiness.canSubmit && !submittedMessage && (
                  <div role="status" data-testid="submission-requirements" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                    <p className="font-semibold">Your course is not ready for admin approval yet.</p>
                    <ul className="mt-2 space-y-1.5">
                      {readiness.checklist.map((item) => (
                        <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <strong className={item.passed ? 'text-emerald-800' : item.required ? 'text-rose-800' : 'text-slate-700'}>
                              {item.label}:
                            </strong>{' '}
                            {item.detail}
                          </span>
                          {!item.passed && (
                            <button
                              type="button"
                              onClick={() => setStep(item.stepIndex)}
                              className="font-semibold text-violet-700 underline hover:text-violet-900"
                            >
                              Fix in Step {item.stepIndex + 1}
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {submittedMessage && (
                  <p role="status" className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3 font-semibold text-emerald-900">
                    <CheckCircle2 className="size-4" aria-hidden /> {submittedMessage}
                  </p>
                )}
                {savedCourse && !submittedMessage && (
                  <p role="status" className="rounded-lg border border-blue-200 bg-blue-50 p-3 font-semibold text-blue-900">
                    Draft saved! <Link href={`/tutor/courses/${savedCourse.courseId}`} className="underline">Open saved course</Link>
                  </p>
                )}

                <Problem error={saveDraft.error || submitForApproval.error} />

                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    busy={saveDraft.isPending}
                    onClick={() => {
                      if (!saveDraft.isPending && !submitForApproval.isPending) saveDraft.mutate();
                    }}
                    disabled={!readiness.canSaveDraft || saveDraft.isPending || submitForApproval.isPending}
                  >
                    Save Draft
                  </Button>
                  <Button
                    variant="accent"
                    busy={submitForApproval.isPending}
                    onClick={() => {
                      if (!submitForApproval.isPending && !saveDraft.isPending) submitForApproval.mutate();
                    }}
                    disabled={!readiness.canSubmit || saveDraft.isPending || submitForApproval.isPending || !!submittedMessage}
                  >
                    Submit for Admin Approval
                  </Button>
                </div>
              </div>
            </Card>
          )}

          <div className="flex justify-between">
            <Button variant="outline" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>Previous</Button>
            <Button variant="accent" disabled={step === STEPS.length - 1} onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}>Next Step</Button>
          </div>
        </div>

        <aside aria-label="AI Course Assistant">
          <AiAssistant
            subjectId={selectedExpertise?.subjectId ?? null}
            subjectName={selectedExpertise?.subjectName ?? ''}
            educationLevelId={educationLevelId || selectedExpertise?.educationLevelId || undefined}
            educationLevelName={options.data.educationLevels.find((l) => l.id === (educationLevelId || selectedExpertise?.educationLevelId))?.name}
            title={title}
            description={description}
            difficultyLevel={difficultyLevel}
            durationHours={estimatedDurationHours}
            languageCode={languageCode}
            outcomes={outcomes}
            modules={modules}
            setDescription={setDescription}
            setDurationHours={setEstimatedDurationHours}
            setOutcomes={(v) => setOutcomes(v.length ? v : [''])}
            setModules={setModules}
            onQuestions={(text) => setQuestionSets((prev) => [...prev, text])}
          />
        </aside>
      </div>
    </div>
  );
}
