'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Mic, MessageCircleQuestion, Pause, Play, Square, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Attachments } from '@/components/ask-tutor/thread';
import { useApi } from '@/components/query';
import { Button, cx } from '@/components/ui';
import { useDictation } from '@/hooks/useDictation';
import { api } from '@/lib/api';
import {
  ASK_BASE, ASK_OPTIONS, ASK_QUESTIONS, QUESTION_MAX, VOICE_LANGUAGES, chaptersPath, clock, readDraft, writeDraft,
  type AskOptions, type AttachmentRef, type Chapters, type CreatedQuestion,
} from '@/lib/askTutor';
import { useSession } from '@/lib/session';

export interface AskContext { courseId?: string; moduleId?: string; lessonId?: string }

const CONSENT_KEY = 'ask-tutor:voice-consent';
const selectClass = 'min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:bg-slate-100';

/** The "Ask My Tutor" button. Nothing is fetched until the dialog is opened. */
export function AskTutorButton({ context, className }: { context?: AskContext; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button" onClick={() => setOpen(true)}
        className={cx('inline-flex min-h-11 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600', className)}
      >
        <MessageCircleQuestion className="size-4" aria-hidden />Ask My Tutor
      </button>
      {open && <AskTutorDialog context={context} onClose={() => setOpen(false)} />}
    </>
  );
}

export function AskTutorDialog({ context, onClose }: { context?: AskContext; onClose: () => void }) {
  const { user } = useSession();
  const client = useQueryClient();
  const dialog = useRef<HTMLDialogElement>(null);
  const uid = useId();
  const options = useApi<AskOptions>(ASK_OPTIONS);
  const draft = useMemo(() => readDraft(user?.id, typeof window === 'undefined' ? null : window.sessionStorage), [user?.id]);

  const [courseId, setCourseId] = useState(context?.courseId ?? draft?.courseId ?? '');
  const [subjectKey, setSubjectKey] = useState('');
  const [tutorId, setTutorId] = useState(draft?.tutorId ?? '');
  const [moduleId, setModuleId] = useState(context?.moduleId ?? draft?.moduleId ?? '');
  const [lessonId, setLessonId] = useState(context?.lessonId ?? draft?.lessonId ?? '');
  const [text, setText] = useState(draft?.text ?? '');
  const [voice, setVoice] = useState(draft?.voice ?? false);
  const [language, setLanguage] = useState(draft?.language ?? 'en-IN');
  const [reviewed, setReviewed] = useState(false);
  const [dictated, setDictated] = useState(false);
  const [consent, setConsent] = useState(false);
  const [files, setFiles] = useState<AttachmentRef[]>([]);
  const [done, setDone] = useState<CreatedQuestion | null>(null);
  const requestId = useRef(crypto.randomUUID());
  const inFlight = useRef(false); // set synchronously, so a double click cannot start two sends before the first re-render

  // The native dialog gives focus trapping, Escape to close and a backdrop.
  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    try { setConsent(window.sessionStorage.getItem(CONSENT_KEY) === '1'); } catch { /* storage blocked */ }
    return () => { if (d?.open) d.close(); };
  }, []);

  const subjects = options.data?.subjects ?? [];
  const keyOf = (s: AskOptions['subjects'][number]) => s.subjectId ?? `none:${s.subjectName}`;
  // Resolve the starting selection once options arrive: the lesson's course wins, then a draft.
  useEffect(() => {
    if (!options.data || subjectKey) return;
    const found = subjects.find((s) => s.courses.some((c) => c.courseId === courseId));
    if (found) setSubjectKey(keyOf(found));
    else if (subjects.length === 1) setSubjectKey(keyOf(subjects[0]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.data]);

  const subject = subjects.find((s) => keyOf(s) === subjectKey);
  const courses = subject?.courses ?? [];
  const course = courses.find((c) => c.courseId === courseId);
  const tutors = course?.tutors ?? [];
  useEffect(() => {
    if (!subject) return;
    if (courses.length === 1 && !courseId) setCourseId(courses[0].courseId);
  }, [subject, courses, courseId]);
  useEffect(() => {
    if (course && tutors.length === 1 && !tutorId) setTutorId(tutors[0].tutorId);
    if (course && tutorId && !tutors.some((t) => t.tutorId === tutorId)) setTutorId('');
  }, [course, tutors, tutorId]);

  const chapters = useApi<Chapters>(courseId && tutorId ? chaptersPath(courseId) : null);
  const chapter = chapters.data?.chapters.find((c) => c.id === moduleId);

  const dictation = useDictation((phrase) => {
    if (!phrase) return;
    setDictated(true);
    setReviewed(false);
    setText((t) => `${t}${t && !/\s$/.test(t) ? ' ' : ''}${phrase}`.slice(0, QUESTION_MAX));
  });

  // Keep the typed text if the tab is reloaded or the request fails. Text only; audio is never stored.
  useEffect(() => {
    if (done) return;
    writeDraft(user?.id, window.sessionStorage, { tutorId, courseId, moduleId, lessonId, text, voice, language });
  }, [user?.id, tutorId, courseId, moduleId, lessonId, text, voice, language, done]);

  const submit = useMutation({
    mutationFn: async () => { if (inFlight.current) throw new Error('Already sending.'); inFlight.current = true; try { return await api<CreatedQuestion>(ASK_QUESTIONS, {
      method: 'POST',
      body: JSON.stringify({
        tutorId, courseId, moduleId: moduleId || undefined, lessonId: lessonId || undefined,
        question: text.trim(), inputMethod: voice && dictated ? 'VOICE' : 'TEXT', inputLanguage: voice && dictated ? language : undefined,
        requestId: requestId.current, attachments: files.length ? files : undefined,
      }),
    }); } finally { inFlight.current = false; } },
    onSuccess: (res) => {
      writeDraft(user?.id, window.sessionStorage, null);
      requestId.current = crypto.randomUUID();
      setDone(res);
      void client.invalidateQueries({ queryKey: [user?.id] });
    },
  });

  const voiceReady = !voice || (reviewed && dictation.state !== 'listening');
  const canSend = !!tutorId && !!courseId && text.trim().length > 0 && voiceReady && !submit.isPending;

  const close = () => { dictation.stop(); onClose(); };
  const acceptConsent = () => { try { window.sessionStorage.setItem(CONSENT_KEY, '1'); } catch { /* storage blocked */ } setConsent(true); };

  return (
    <dialog
      ref={dialog} aria-labelledby={`${uid}-t`} onClose={close} onCancel={() => dictation.stop()}
      className="m-auto w-[min(40rem,calc(100vw-1rem))] max-h-[calc(100dvh-1rem)] overflow-y-auto rounded-2xl p-0 shadow-2xl backdrop:bg-slate-900/50"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 id={`${uid}-t`} className="text-lg font-bold">Ask My Tutor</h2>
        <button type="button" aria-label="Close" onClick={() => dialog.current?.close()} className="grid size-11 place-items-center rounded-lg hover:bg-slate-100"><X className="size-5" aria-hidden /></button>
      </div>

      {done ? (
        <div className="space-y-3 p-4" role="status">
          <p className="font-semibold text-emerald-700">{done.deduplicated ? 'This question was already sent.' : 'Your question was sent.'}</p>
          <p className="text-sm text-slate-700">{done.question.tutor.name} will be notified. You will get a notification when they reply.</p>
          <div className="flex flex-wrap gap-2">
            <Link href={`/student/questions/${done.question.id}`} className="inline-flex min-h-11 items-center rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700">View my question</Link>
            <Button type="button" variant="outline" onClick={() => dialog.current?.close()}>Close</Button>
          </div>
        </div>
      ) : options.isError ? (
        <div role="alert" className="space-y-2 p-4 text-sm text-red-700">
          <p>Your tutors could not be loaded. {options.error.message}</p>
          <Button type="button" variant="outline" onClick={() => void options.refetch()}>Try again</Button>
        </div>
      ) : options.isLoading ? (
        <p className="p-4 text-sm text-slate-600" role="status">Loading your subjects and tutors…</p>
      ) : subjects.length === 0 ? (
        <div className="space-y-2 p-4 text-sm text-slate-700">
          <p className="font-semibold">No tutor is available to ask yet.</p>
          <p>You can ask a tutor who teaches a course you are currently studying. Once you are enrolled and a tutor is assigned, they will appear here.</p>
        </div>
      ) : (
        <form
          className="space-y-4 p-4" aria-label="Ask a question"
          onSubmit={(e) => { e.preventDefault(); if (canSend) submit.mutate(); }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`${uid}-s`} className="mb-1 block text-sm font-semibold">Subject</label>
              <select id={`${uid}-s`} className={selectClass} value={subjectKey} onChange={(e) => { setSubjectKey(e.target.value); setCourseId(''); setTutorId(''); setModuleId(''); setLessonId(''); }}>
                <option value="">Select a subject</option>
                {subjects.map((s) => <option key={keyOf(s)} value={keyOf(s)}>{s.subjectName}</option>)}
              </select>
            </div>
            {courses.length > 1 && (
              <div>
                <label htmlFor={`${uid}-c`} className="mb-1 block text-sm font-semibold">Course</label>
                <select id={`${uid}-c`} className={selectClass} value={courseId} onChange={(e) => { setCourseId(e.target.value); setTutorId(''); setModuleId(''); setLessonId(''); }}>
                  <option value="">Select a course</option>
                  {courses.map((c) => <option key={c.courseId} value={c.courseId}>{c.courseTitle}</option>)}
                </select>
              </div>
            )}
            <div>
              <label htmlFor={`${uid}-u`} className="mb-1 block text-sm font-semibold">Tutor</label>
              <select id={`${uid}-u`} className={selectClass} value={tutorId} disabled={!course} onChange={(e) => setTutorId(e.target.value)}>
                <option value="">{course ? 'Select a tutor' : 'Choose a subject first'}</option>
                {tutors.map((t) => <option key={t.tutorId} value={t.tutorId}>{t.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor={`${uid}-m`} className="mb-1 block text-sm font-semibold">Chapter <span className="font-normal text-slate-500">(optional)</span></label>
              <select id={`${uid}-m`} className={selectClass} value={moduleId} disabled={!tutorId || chapters.isLoading} onChange={(e) => { setModuleId(e.target.value); setLessonId(''); }}>
                <option value="">{chapters.isLoading ? 'Loading chapters…' : 'No specific chapter'}</option>
                {chapters.data?.chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </div>
            {chapter && chapter.topics.length > 0 && (
              <div>
                <label htmlFor={`${uid}-l`} className="mb-1 block text-sm font-semibold">Topic <span className="font-normal text-slate-500">(optional)</span></label>
                <select id={`${uid}-l`} className={selectClass} value={lessonId} onChange={(e) => setLessonId(e.target.value)}>
                  <option value="">No specific topic</option>
                  {chapter.topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
              </div>
            )}
          </div>

          <div role="group" aria-label="How do you want to ask?" className="inline-flex rounded-lg border border-slate-300 p-0.5">
            {([['Type', false], ['Voice', true]] as const).map(([label, isVoice]) => (
              <button
                key={label} type="button" aria-pressed={voice === isVoice}
                onClick={() => { if (voice && !isVoice) dictation.stop(); setVoice(isVoice); }}
                className={cx('min-h-10 rounded-md px-4 text-sm font-semibold', voice === isVoice ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-slate-100')}
              >{label}</button>
            ))}
          </div>

          {voice && !dictation.supported && (
            <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Voice input is not available in this browser. Please type your question instead, or use a recent version of Chrome, Edge or Safari.</p>
          )}
          {voice && dictation.supported && !consent && (
            <div className="space-y-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="group" aria-label="Voice input notice">
              <p className="font-semibold">Before you use your voice</p>
              <p>Your browser’s speech service turns your voice into text, and its provider may process the audio. We never receive or store the audio, only the text you send. If you are under 18, ask a parent or teacher before using voice.</p>
              <Button type="button" variant="outline" onClick={acceptConsent}>I understand, continue</Button>
            </div>
          )}
          {voice && dictation.supported && consent && (
            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
              <div className="flex flex-wrap items-end gap-2">
                <div>
                  <label htmlFor={`${uid}-g`} className="mb-1 block text-xs font-semibold">Language you will speak</label>
                  <select id={`${uid}-g`} className={cx(selectClass, 'w-auto')} value={language} disabled={dictation.state === 'listening'} onChange={(e) => setLanguage(e.target.value)}>
                    {VOICE_LANGUAGES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                  </select>
                </div>
                {dictation.state === 'listening' ? (
                  <>
                    <Button type="button" variant="outline" onClick={dictation.pause}><Pause className="size-4" aria-hidden />Pause</Button>
                    <Button type="button" variant="outline" onClick={dictation.stop}><Square className="size-4" aria-hidden />Stop</Button>
                  </>
                ) : dictation.state === 'paused' ? (
                  <>
                    <Button type="button" variant="outline" onClick={dictation.resume}><Play className="size-4" aria-hidden />Resume</Button>
                    <Button type="button" variant="outline" onClick={dictation.stop}><Square className="size-4" aria-hidden />Stop</Button>
                  </>
                ) : (
                  <Button type="button" variant="outline" onClick={() => dictation.start(language)}><Mic className="size-4" aria-hidden />{dictated ? 'Record more' : 'Start recording'}</Button>
                )}
                <span aria-live="polite" className="text-sm text-slate-600">
                  {dictation.state === 'listening' ? `Listening… ${clock(dictation.seconds)}` : dictation.state === 'paused' ? `Paused ${clock(dictation.seconds)}` : ''}
                </span>
              </div>
              {dictation.interim && <p className="text-sm italic text-slate-500" aria-live="polite">{dictation.interim}</p>}
              {dictation.error && <p role="alert" className="text-sm text-red-700">{dictation.error}</p>}
            </div>
          )}

          <div>
            <label htmlFor={`${uid}-q`} className="mb-1 block text-sm font-semibold">{voice ? 'Your question (edit the text if anything is wrong)' : 'Your question'}</label>
            <textarea
              id={`${uid}-q`} rows={5} value={text} maxLength={QUESTION_MAX}
              onChange={(e) => { setText(e.target.value); setReviewed(false); }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-indigo-600"
              placeholder={voice ? 'Your spoken words appear here' : 'Write what you did not understand'}
              aria-describedby={`${uid}-n`}
            />
            <p id={`${uid}-n`} className="mt-1 text-xs text-slate-500">{text.length}/{QUESTION_MAX}. We keep your words exactly as you write or say them; nothing is translated.</p>
          </div>

          {voice && (
            <label className="flex min-h-11 items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 size-4" checked={reviewed} disabled={!text.trim()} onChange={(e) => setReviewed(e.target.checked)} />
              <span>I have read this text and it says what I mean.</span>
            </label>
          )}

          <Attachments initPath={`${ASK_BASE}/attachments`} enabled={options.data?.attachments.enabled ?? false} value={files} onChange={setFiles} maxFiles={options.data?.attachments.maxFiles} disabled={submit.isPending} />

          {submit.isError && <p role="alert" className="text-sm text-red-700">{submit.error.message} Your question has been kept, so you can try again.</p>}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
            <Link href="/student/questions" className="text-sm font-semibold text-indigo-700 underline">My questions</Link>
            <Button type="submit" variant="accent" busy={submit.isPending} disabled={!canSend} className="bg-indigo-600 hover:bg-indigo-700">Send to tutor</Button>
          </div>
        </form>
      )}
    </dialog>
  );
}
