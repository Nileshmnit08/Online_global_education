'use client';

import { useMutation } from '@tanstack/react-query';
import { BookOpen, Check, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, cx } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import {
  type ApplyMode, type AssessmentDraft, type CurriculumDraft, type DescriptionDraft, type DraftModule, type AiKind,
  type LessonDraft, type ModuleContentDraft, type OutcomesDraft,
  combineText, descriptionDraftToText, DESCRIPTION_MAX, FRIENDLY_ERRORS, lessonDraftToText, LESSON_TEXT_MAX,
  mergeModuleLessons, mergeModules, mergeOutcomes, questionsToText,
} from './helpers';

interface Status { available: boolean; provider: string; simulated: boolean; reason?: string }
interface Generated { kind: AiKind; draft: unknown; provider: string; simulated: boolean }

export interface AssistantProps {
  subjectId: string | null;
  subjectName: string;
  educationLevelId?: string;
  educationLevelName?: string;
  title: string;
  description: string;
  difficultyLevel: string;
  durationHours: number;
  languageCode: string;
  outcomes: string[];
  modules: DraftModule[];
  setDescription: (v: string) => void;
  setDurationHours: (v: number) => void;
  setOutcomes: (v: string[]) => void;
  setModules: (v: DraftModule[]) => void;
  onQuestions: (text: string) => void;
}

const field = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-sm';

const ACTIONS: { kind: AiKind; label: string; target?: 'module' | 'lesson' }[] = [
  { kind: 'description', label: 'Generate course description' },
  { kind: 'outcomes', label: 'Generate learning objectives' },
  { kind: 'curriculum', label: 'Generate curriculum' },
  { kind: 'module', label: 'Generate module content', target: 'module' },
  { kind: 'lesson', label: 'Generate lesson content', target: 'lesson' },
  { kind: 'assessment', label: 'Generate practice questions', target: 'lesson' },
];

function Txt({ label, value, onChange, rows = 3 }: { label: string; value: string; onChange: (v: string) => void; rows?: number }) {
  return (
    <label className="block text-xs font-semibold text-slate-700">{label}
      <textarea rows={rows} className={cx(field, 'mt-1 font-normal')} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function Lines({ label, items, onChange }: { label: string; items: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-xs font-semibold text-slate-700">{label}</legend>
      {items.map((it, i) => (
        <div key={i} className="flex gap-1">
          <input aria-label={`${label} ${i + 1}`} className={cx(field, 'min-h-9')} value={it} onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))} />
          <button type="button" aria-label={`Remove ${label} ${i + 1}`} className="rounded-lg border border-slate-300 px-2" onClick={() => onChange(items.filter((_, j) => j !== i))}><Trash2 className="size-3.5" aria-hidden /></button>
        </div>
      ))}
    </fieldset>
  );
}

function OutlineEditor({ lessons, onChange }: { lessons: { title: string; objective: string; durationMinutes: number }[]; onChange: (v: { title: string; objective: string; durationMinutes: number }[]) => void }) {
  return (
    <div className="space-y-2">
      {lessons.map((l, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_4.5rem_auto] gap-1 rounded-lg border border-slate-200 p-2">
          <input aria-label={`Lesson ${i + 1} title`} className={field} value={l.title} onChange={(e) => onChange(lessons.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
          <input aria-label={`Lesson ${i + 1} minutes`} type="number" min={1} className={field} value={l.durationMinutes} onChange={(e) => onChange(lessons.map((x, j) => (j === i ? { ...x, durationMinutes: Number(e.target.value) || 10 } : x)))} />
          <button type="button" aria-label={`Remove lesson ${i + 1}`} className="rounded-lg border border-slate-300 px-2" onClick={() => onChange(lessons.filter((_, j) => j !== i))}><Trash2 className="size-3.5" aria-hidden /></button>
          <input aria-label={`Lesson ${i + 1} objective`} className={cx(field, 'col-span-full')} value={l.objective} onChange={(e) => onChange(lessons.map((x, j) => (j === i ? { ...x, objective: e.target.value } : x)))} />
        </div>
      ))}
    </div>
  );
}

export function AiAssistant(p: AssistantProps) {
  const status = useApi<Status>('/tutors/me/course-ai/status');
  const [moduleIdx, setModuleIdx] = useState(0);
  const [lessonIdx, setLessonIdx] = useState(0);
  const [job, setJob] = useState<{ kind: AiKind; state: 'loading' | 'error' | 'preview'; error?: string; code?: string } | null>(null);
  const [draft, setDraft] = useState<unknown>(null);
  const [simulated, setSimulated] = useState(false);
  const [mode, setMode] = useState<ApplyMode>('append');
  const [useDuration, setUseDuration] = useState(false);
  const [done, setDone] = useState('');
  const ticket = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const available = status.data?.available === true;
  const mod = p.modules[Math.min(moduleIdx, p.modules.length - 1)];
  const lesson = mod?.lessons[Math.min(lessonIdx, (mod?.lessons.length ?? 1) - 1)];

  const body = (kind: AiKind) => ({
    subjectId: p.subjectId,
    educationLevelId: p.educationLevelId || undefined,
    title: p.title.trim() || undefined,
    description: p.description.trim() || undefined,
    studentLevel: p.difficultyLevel,
    durationHours: p.durationHours,
    languageCode: p.languageCode || 'en',
    objectives: p.outcomes.map((o) => o.trim()).filter(Boolean),
    targetGrade: p.educationLevelName,
    existingModules: p.modules.map((m) => m.title.trim()).filter(Boolean),
    ...(kind === 'module' || kind === 'lesson' || kind === 'assessment' ? { moduleTitle: mod?.title, moduleDescription: mod?.description.trim() || undefined } : {}),
    ...(kind === 'lesson' || kind === 'assessment' ? { lessonTitle: lesson?.title, lessonObjective: lesson?.summary.trim().slice(0, 400) || undefined } : {}),
  });

  const generate = useMutation({
    mutationFn: ({ kind, signal }: { kind: AiKind; signal: AbortSignal }) =>
      api<Generated>(`/tutors/me/course-ai/generate/${kind}`, { method: 'POST', body: JSON.stringify(body(kind)), signal }),
  });

  const start = (kind: AiKind) => {
    if (generate.isPending) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const mine = ++ticket.current;
    setDone('');
    setMode('append');
    setUseDuration(false);
    setJob({ kind, state: 'loading' });
    generate.mutate(
      { kind, signal: controller.signal },
      {
        onSuccess: (res) => {
          if (mine !== ticket.current) return; // cancelled while waiting: the answer is discarded
          setDraft(res.draft);
          setSimulated(res.simulated);
          setJob({ kind, state: 'preview' });
        },
        onError: (e) => {
          if (mine !== ticket.current) return;
          const code = e instanceof ApiError ? e.code : '';
          setJob({ kind, state: 'error', code, error: FRIENDLY_ERRORS[code] ?? (e instanceof Error ? e.message : 'Something went wrong.') });
        },
      },
    );
  };
  const cancel = () => {
    ticket.current++;
    abortRef.current?.abort();
    abortRef.current = null;
    setJob(null);
    setDraft(null);
  };
  const finish = (message: string) => { ticket.current++; setJob(null); setDraft(null); setDone(message); };

  const accept = () => {
    if (!job) return;
    if (job.kind === 'description') {
      const d = draft as DescriptionDraft;
      const text = descriptionDraftToText(d);
      p.setDescription(combineText(p.description, text, mode).slice(0, DESCRIPTION_MAX));
      p.setOutcomes(mergeOutcomes(p.outcomes, [...d.objectives, ...d.learningOutcomes]));
      if (useDuration) p.setDurationHours(d.suggestedDurationHours);
      return finish('Added to your course. Your own text was kept. Review it, then save your draft.');
    }
    if (job.kind === 'outcomes') {
      p.setOutcomes(mergeOutcomes(p.outcomes, (draft as OutcomesDraft).outcomes));
      return finish('Learning outcomes added after yours.');
    }
    if (job.kind === 'curriculum') {
      p.setModules(mergeModules(p.modules, (draft as CurriculumDraft).modules));
      return finish('Modules added after your own. Open Step 4 to review them.');
    }
    if (job.kind === 'module') {
      p.setModules(p.modules.map((m, i) => (i === moduleIdx ? mergeModuleLessons(m, draft as ModuleContentDraft) : m)));
      return finish('Lessons added to the module. Open Step 4 to review them.');
    }
    if (job.kind === 'lesson') {
      const text = lessonDraftToText(draft as LessonDraft);
      p.setModules(p.modules.map((m, i) => (i !== moduleIdx ? m : { ...m, lessons: m.lessons.map((l, j) => (j === lessonIdx ? { ...l, summary: combineText(l.summary, text, mode) } : l)) })));
      return finish('Lesson content added. Open Step 4 to review it.');
    }
    p.onQuestions(questionsToText(draft as AssessmentDraft));
    return finish('Practice questions kept for your review in Step 6. They are not saved with the course.');
  };

  const needsTarget = (kind: AiKind) => ACTIONS.find((a) => a.kind === kind)?.target;
  const existingText = job?.kind === 'description' ? p.description : job?.kind === 'lesson' ? lesson?.summary ?? '' : '';
  const hasExisting = existingText.trim().length > 0;
  const lessonText = job?.kind === 'lesson' && draft ? lessonDraftToText(draft as LessonDraft) : '';
  const tooLong = job?.kind === 'lesson' && combineText(lesson?.summary ?? '', lessonText, mode).length > LESSON_TEXT_MAX;

  let preview: ReactNode = null;
  if (job?.state === 'preview' && draft) {
    const set = (v: unknown) => setDraft(v);
    if (job.kind === 'description') {
      const d = draft as DescriptionDraft;
      preview = (
        <div className="space-y-2">
          <Txt label="Overview" value={d.overview} onChange={(v) => set({ ...d, overview: v })} rows={4} />
          <Lines label="Objective" items={d.objectives} onChange={(v) => set({ ...d, objectives: v })} />
          <Txt label="Target audience" value={d.targetAudience} onChange={(v) => set({ ...d, targetAudience: v })} rows={2} />
          <Lines label="Prerequisite" items={d.prerequisites} onChange={(v) => set({ ...d, prerequisites: v })} />
          <Lines label="Learning outcome" items={d.learningOutcomes} onChange={(v) => set({ ...d, learningOutcomes: v })} />
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={useDuration} onChange={(e) => setUseDuration(e.target.checked)} />
            Also set the course duration to
            <input aria-label="Suggested duration hours" type="number" min={1} max={500} className="w-16 rounded border border-slate-300 p-1" value={d.suggestedDurationHours} onChange={(e) => set({ ...d, suggestedDurationHours: Number(e.target.value) || 1 })} /> hours
          </label>
        </div>
      );
    } else if (job.kind === 'outcomes') {
      const d = draft as OutcomesDraft;
      preview = <Lines label="Outcome" items={d.outcomes} onChange={(v) => set({ outcomes: v })} />;
    } else if (job.kind === 'curriculum') {
      const d = draft as CurriculumDraft;
      const upd = (i: number, m: Partial<CurriculumDraft['modules'][number]>) => set({ modules: d.modules.map((x, j) => (j === i ? { ...x, ...m } : x)) });
      preview = (
        <div className="space-y-3">
          {d.modules.map((m, i) => (
            <div key={i} className="space-y-2 rounded-xl border border-slate-200 p-2">
              <div className="flex gap-1">
                <input aria-label={`Generated module ${i + 1} title`} className={cx(field, 'font-semibold')} value={m.title} onChange={(e) => upd(i, { title: e.target.value })} />
                <button type="button" aria-label={`Remove generated module ${i + 1}`} className="rounded-lg border border-slate-300 px-2" onClick={() => set({ modules: d.modules.filter((_, j) => j !== i) })}><Trash2 className="size-3.5" aria-hidden /></button>
              </div>
              <Txt label="Description" value={m.description} onChange={(v) => upd(i, { description: v })} rows={2} />
              <OutlineEditor lessons={m.lessons} onChange={(lessons) => upd(i, { lessons })} />
            </div>
          ))}
        </div>
      );
    } else if (job.kind === 'module') {
      const d = draft as ModuleContentDraft;
      preview = (
        <div className="space-y-2">
          <Txt label="Module description (kept if you already wrote one)" value={d.description} onChange={(v) => set({ ...d, description: v })} rows={2} />
          <OutlineEditor lessons={d.lessons} onChange={(lessons) => set({ ...d, lessons })} />
        </div>
      );
    } else if (job.kind === 'lesson') {
      const d = draft as LessonDraft;
      preview = (
        <div className="space-y-2">
          <Txt label="Introduction" value={d.introduction} onChange={(v) => set({ ...d, introduction: v })} />
          <Txt label="Explanation" value={d.explanation} onChange={(v) => set({ ...d, explanation: v })} rows={6} />
          <Lines label="Example" items={d.examples} onChange={(v) => set({ ...d, examples: v })} />
          <Lines label="Key concept" items={d.keyConcepts} onChange={(v) => set({ ...d, keyConcepts: v })} />
          <Txt label="Summary" value={d.summary} onChange={(v) => set({ ...d, summary: v })} rows={2} />
          <Lines label="Practice activity" items={d.practiceActivities} onChange={(v) => set({ ...d, practiceActivities: v })} />
          <Lines label="Revision point" items={d.revisionPoints} onChange={(v) => set({ ...d, revisionPoints: v })} />
          <p className={cx('text-xs', tooLong ? 'font-semibold text-red-700' : 'text-slate-500')}>{lessonText.length} / {LESSON_TEXT_MAX} characters{tooLong ? ' — too long to add; shorten it' : ''}</p>
        </div>
      );
    } else {
      const d = draft as AssessmentDraft;
      preview = (
        <div className="space-y-3">
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">Suggested answers and explanations are drafts. Check every one before using it. This is not grading.</p>
          {d.multipleChoice.map((q, i) => (
            <div key={`m${i}`} className="space-y-1 rounded-lg border border-slate-200 p-2">
              <Txt label={`Multiple choice ${i + 1}`} value={q.question} rows={2} onChange={(v) => set({ ...d, multipleChoice: d.multipleChoice.map((x, j) => (j === i ? { ...x, question: v } : x)) })} />
              {q.options.map((o, n) => (
                <label key={n} className="flex items-center gap-1 text-xs">
                  <input type="radio" name={`correct-${i}`} checked={q.correctIndex === n} onChange={() => set({ ...d, multipleChoice: d.multipleChoice.map((x, j) => (j === i ? { ...x, correctIndex: n } : x)) })} aria-label={`Mark option ${n + 1} of question ${i + 1} correct`} />
                  <input aria-label={`Question ${i + 1} option ${n + 1}`} className={field} value={o} onChange={(e) => set({ ...d, multipleChoice: d.multipleChoice.map((x, j) => (j === i ? { ...x, options: x.options.map((y, k) => (k === n ? e.target.value : y)) } : x)) })} />
                </label>
              ))}
              <Txt label="Explanation" value={q.explanation} rows={2} onChange={(v) => set({ ...d, multipleChoice: d.multipleChoice.map((x, j) => (j === i ? { ...x, explanation: v } : x)) })} />
            </div>
          ))}
          {d.shortAnswer.map((q, i) => (
            <div key={`s${i}`} className="space-y-1 rounded-lg border border-slate-200 p-2">
              <Txt label={`Short answer ${i + 1}`} value={q.question} rows={2} onChange={(v) => set({ ...d, shortAnswer: d.shortAnswer.map((x, j) => (j === i ? { ...x, question: v } : x)) })} />
              <Txt label="Model answer" value={q.modelAnswer} rows={2} onChange={(v) => set({ ...d, shortAnswer: d.shortAnswer.map((x, j) => (j === i ? { ...x, modelAnswer: v } : x)) })} />
            </div>
          ))}
          {d.descriptive.map((q, i) => (
            <div key={`d${i}`} className="space-y-1 rounded-lg border border-slate-200 p-2">
              <Txt label={`Descriptive ${i + 1}`} value={q.question} rows={2} onChange={(v) => set({ ...d, descriptive: d.descriptive.map((x, j) => (j === i ? { ...x, question: v } : x)) })} />
              <Txt label="Marking guidance" value={q.markingGuidance} rows={2} onChange={(v) => set({ ...d, descriptive: d.descriptive.map((x, j) => (j === i ? { ...x, markingGuidance: v } : x)) })} />
            </div>
          ))}
          {d.exercises.map((q, i) => (
            <div key={`e${i}`} className="space-y-1 rounded-lg border border-slate-200 p-2">
              <Txt label={`Exercise ${i + 1}: ${q.title}`} value={q.instructions} rows={2} onChange={(v) => set({ ...d, exercises: d.exercises.map((x, j) => (j === i ? { ...x, instructions: v } : x)) })} />
            </div>
          ))}
        </div>
      );
    }
  }

  const noSubject = !p.subjectId;

  return (
    <Card title="AI Course Assistant" action={<Sparkles className="size-4 text-(--accent)" aria-hidden />}>
      <p className="mb-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-700">
        AI writes drafts only. Nothing is saved until you accept it and then save your course. AI never submits, approves or publishes.
      </p>

      {status.isLoading && <p role="status" className="text-xs text-slate-600">Checking the AI assistant…</p>}
      {(status.isError || (status.data && !status.data.available)) && (
        <p role="status" data-testid="ai-unavailable" className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
          {status.isError ? 'We could not reach the AI assistant.' : FRIENDLY_ERRORS.AI_NOT_CONFIGURED} The course builder works as normal without it.
        </p>
      )}
      {status.data?.simulated && (
        <p data-testid="ai-simulated" className="mb-3 rounded-lg border border-purple-300 bg-purple-50 p-2 text-xs font-semibold text-purple-900">
          SIMULATED PROVIDER: canned test content, not live AI.
        </p>
      )}

      {!job && (
        <>
          <div className="mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            <label className="text-xs font-semibold">Module
              <select aria-label="AI target module" className={cx(field, 'mt-1 min-h-9')} value={moduleIdx} onChange={(e) => { setModuleIdx(Number(e.target.value)); setLessonIdx(0); }}>
                {p.modules.map((m, i) => <option key={i} value={i}>{m.title || `Module ${i + 1}`}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold">Lesson
              <select aria-label="AI target lesson" className={cx(field, 'mt-1 min-h-9')} value={lessonIdx} onChange={(e) => setLessonIdx(Number(e.target.value))}>
                {mod?.lessons.map((l, i) => <option key={i} value={i}>{l.title || `Lesson ${i + 1}`}</option>)}
              </select>
            </label>
          </div>
          <div className="space-y-1.5">
            {ACTIONS.map((a) => (
              <button
                key={a.kind}
                type="button"
                disabled={!available || noSubject}
                onClick={() => start(a.kind)}
                className="flex min-h-10 w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-start text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <BookOpen className="size-3.5 shrink-0 text-(--accent)" aria-hidden />
                <span>{a.label}</span>
              </button>
            ))}
          </div>
          {noSubject && <p className="mt-2 text-xs text-slate-600">Choose your subject in Step 1 first.</p>}
          {done && <p role="status" data-testid="ai-done" className="mt-3 rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-xs font-semibold text-emerald-900">{done}</p>}
        </>
      )}

      {job?.state === 'loading' && (
        <div role="status" data-testid="ai-loading" className="space-y-2">
          <p className="text-xs font-semibold text-slate-800">Drafting with AI… this can take up to a minute.</p>
          <Button variant="outline" onClick={cancel}><X className="size-4" aria-hidden /> Cancel</Button>
        </div>
      )}

      {job?.state === 'error' && (
        <div role="alert" data-testid="ai-error" className="space-y-2">
          <p className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-900">{job.error} Your course was not changed.</p>
          <div className="flex flex-wrap gap-2">
            {job.code !== 'AI_NOT_CONFIGURED' && job.code !== 'AI_INVALID_CREDENTIALS' && (
              <Button variant="accent" onClick={() => start(job.kind)}><RefreshCw className="size-4" aria-hidden /> Try again</Button>
            )}
            <Button variant="outline" onClick={cancel}>Close</Button>
          </div>
        </div>
      )}

      {job?.state === 'preview' && (
        <div data-testid="ai-preview" className="space-y-3">
          <p className="text-xs font-bold uppercase text-slate-500">
            Draft preview{needsTarget(job.kind) ? ` — ${mod?.title}${needsTarget(job.kind) === 'lesson' ? ` / ${lesson?.title}` : ''}` : ''}
            {simulated ? ' (simulated)' : ''}
          </p>
          <p className="text-xs text-slate-600">Your draft is ready for review. Edit anything below. Nothing is added until you press Accept.</p>
          {preview}
          {hasExisting && (job.kind === 'description' || job.kind === 'lesson') && (
            <fieldset className="rounded-lg border border-slate-200 p-2 text-xs">
              <legend className="px-1 font-semibold">You already wrote text here</legend>
              <label className="flex items-center gap-2"><input type="radio" name="apply-mode" checked={mode === 'append'} onChange={() => setMode('append')} /> Add the AI draft after my text (my text is kept)</label>
              <label className="flex items-center gap-2"><input type="radio" name="apply-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} /> Replace my text with the AI draft</label>
            </fieldset>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="accent" onClick={accept} disabled={!!tooLong}><Check className="size-4" aria-hidden /> Accept</Button>
            <Button variant="outline" onClick={() => start(job.kind)}><RefreshCw className="size-4" aria-hidden /> Regenerate</Button>
            <Button variant="outline" onClick={cancel}><X className="size-4" aria-hidden /> Cancel</Button>
          </div>
        </div>
      )}
    </Card>
  );
}
