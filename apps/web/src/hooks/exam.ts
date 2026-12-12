'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useApi } from '@/components/query';
import { api, ApiError, serverNow } from '@/lib/api';
import { draftsFrom, normalizeAnswer, remainingMs, type AnswerData, type Attempt, type Draft, type ExamInstructions, type QuestionType } from '@/lib/exam';

const fresh = { refetchOnMount: 'always' } as const;

export const useInstructions = (examId: string) => useApi<ExamInstructions>(`/examinations/${encodeURIComponent(examId)}/instructions`, fresh);
export const useAttempt = (attemptId: string | null) => useApi<Attempt>(attemptId && `/examination-attempts/${encodeURIComponent(attemptId)}`, fresh);

export interface ExamAnalytics {
  attemptedCount: number;
  averageScorePercentage: number | null;
  highestScorePercentage: number | null;
  lowestScorePercentage: number | null;
  passPercentage: number | null;
}
export const useExamAnalytics = () => useApi<ExamAnalytics>('/analytics/students/me/examinations', fresh);

/** Time left on the server's clock, ticking each second. Reaching zero is not a submission: the API decides that. */
export function useCountdown(deadlineIso: string) {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    const tick = () => setNow(serverNow());
    const timer = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  return remainingMs(deadlineIso, now);
}

export type SaveState = 'saved' | 'dirty' | 'saving' | 'failed';

/**
 * Keeps the student's answers and sends each to the API as it changes. Each answer is saved on its
 * own; failures are retried with a growing delay and again when the connection returns. The
 * attempt can only be submitted once nothing is waiting to be saved.
 */
export function useAnswerSaver(attempt: Attempt, onClosed: () => void) {
  const store = useRef({
    drafts: draftsFrom(attempt) as Record<string, Draft>,
    state: {} as Record<string, SaveState>,
    version: {} as Record<string, number>,
    inflight: new Set<string>(),
    offline: false,
    problem: '',
  });
  const [, render] = useReducer((n: number) => n + 1, 0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const backoff = useRef(2000);
  const closed = useRef(onClosed);
  closed.current = onClosed;
  const attemptId = attempt.id;

  const send = useCallback(async (questionId: string) => {
    const s = store.current;
    if (s.inflight.has(questionId)) return;
    const version = s.version[questionId];
    const draft = s.drafts[questionId];
    s.inflight.add(questionId);
    s.state[questionId] = 'saving';
    render();
    try {
      await api(`/examination-attempts/${encodeURIComponent(attemptId)}/answers/${encodeURIComponent(questionId)}`, {
        method: 'PUT',
        body: JSON.stringify({ answerData: draft.data, markedForReview: draft.review }),
      });
      s.state[questionId] = s.version[questionId] === version ? 'saved' : 'dirty';
      s.offline = false;
      s.problem = '';
      backoff.current = 2000;
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      s.state[questionId] = 'failed';
      s.offline = status === 0;
      s.problem = error instanceof Error ? error.message : 'Could not save.';
      // 409 means the server has closed the attempt; re-reading it shows what happened.
      if (status === 409) closed.current();
      else if (status === 0 || status >= 500 || status === 429) {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void flush(), backoff.current);
        backoff.current = Math.min(backoff.current * 2, 15_000);
      }
    } finally {
      s.inflight.delete(questionId);
      render();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attemptId]);

  const flush = useCallback(async () => {
    const s = store.current;
    for (let round = 0; round < 3; round++) {
      const waiting = Object.keys(s.drafts).filter((id) => s.state[id] === 'dirty' || s.state[id] === 'failed');
      if (!waiting.length) break;
      await Promise.all(waiting.map(send));
    }
  }, [send]);

  const schedule = (delay: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), delay);
  };

  const change = (questionId: string, type: QuestionType, data: AnswerData, review: boolean, delay = 0) => {
    const s = store.current;
    s.drafts[questionId] = { data: normalizeAnswer(type, data), review };
    s.version[questionId] = (s.version[questionId] ?? 0) + 1;
    s.state[questionId] = 'dirty';
    render();
    schedule(delay);
  };

  useEffect(() => {
    const retry = () => void flush();
    window.addEventListener('online', retry);
    const warn = (e: BeforeUnloadEvent) => {
      if (Object.values(store.current.state).some((v) => v !== 'saved')) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('online', retry);
      window.removeEventListener('beforeunload', warn);
      clearTimeout(timer.current);
    };
  }, [flush]);

  const states = Object.values(store.current.state);
  return {
    drafts: store.current.drafts,
    stateOf: (questionId: string): SaveState => store.current.state[questionId] ?? 'saved',
    change,
    /** Sends everything waiting. True only when every answer is stored on the server. */
    saveAll: async () => {
      clearTimeout(timer.current);
      await flush();
      return Object.values(store.current.state).every((v) => v === 'saved');
    },
    saving: states.some((v) => v === 'saving' || v === 'dirty'),
    failed: states.some((v) => v === 'failed'),
    offline: store.current.offline,
    problem: store.current.problem,
  };
}
