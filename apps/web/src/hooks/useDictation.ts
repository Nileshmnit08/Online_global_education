'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { DICTATION_MAX_SECONDS } from '@/lib/askTutor';

/** The browser's speech recognition. It has no types in the standard library, so only what is used is described. */
interface RecognitionResult { isFinal: boolean; 0: { transcript: string } }
interface RecognitionEvent { resultIndex: number; results: { length: number; [i: number]: RecognitionResult } }
interface Recognition {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
type RecognitionCtor = new () => Recognition;

export const recognitionConstructor = (): RecognitionCtor | null => {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

/** Plain words for what went wrong. The browser's own error code is never shown. */
export function dictationMessage(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed': return 'The microphone is blocked. Allow microphone access for this site in your browser settings, or type your question instead.';
    case 'audio-capture': return 'No microphone was found. Check that one is connected, or type your question instead.';
    case 'network': return 'Voice input could not reach your browser’s speech service. Check your connection and try again, or type your question.';
    case 'language-not-supported': return 'This language is not supported for voice input in your browser. Choose another language or type your question.';
    default: return 'Voice input stopped working. You can try again or type your question.';
  }
}

export type DictationState = 'idle' | 'listening' | 'paused' | 'error';

/**
 * Dictation with the browser's speech recognition: nothing is recorded or uploaded by us and no key is involved.
 * Finished phrases are handed to `onText` (the student's own, editable text box); the phrase still being spoken is
 * `interim`. The microphone is released on stop, on pause, after DICTATION_MAX_SECONDS and when the page is left.
 */
export function useDictation(onText: (text: string) => void) {
  const supported = recognitionConstructor() !== null;
  const [state, setState] = useState<DictationState>('idle');
  const [seconds, setSeconds] = useState(0);
  const [interim, setInterim] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const wanted = useRef<DictationState>('idle'); // what the student asked for; recognisers end on their own after silence
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const restarts = useRef(0);
  const sink = useRef(onText);
  sink.current = onText;
  const language = useRef('en-IN');

  const stopTimer = () => { if (timer.current) { clearInterval(timer.current); timer.current = null; } };
  const release = useCallback(() => {
    stopTimer();
    const r = recognition.current;
    recognition.current = null;
    if (r) { r.onresult = null; r.onerror = null; r.onend = null; try { r.abort(); } catch { /* already stopped */ } }
    setInterim('');
  }, []);

  const begin = useCallback(() => {
    const Ctor = recognitionConstructor();
    if (!Ctor) return;
    release();
    const r = new Ctor();
    r.lang = language.current;
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const part = e.results[i];
        if (part.isFinal) { restarts.current = 0; sink.current(part[0].transcript.trim()); } else live += part[0].transcript;
      }
      setInterim(live);
    };
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return; // silence is not a failure
      wanted.current = 'error';
      setError(dictationMessage(e.error));
      setState('error');
      release();
    };
    r.onend = () => {
      // Browsers end a session after a pause in speech. If the student has not stopped, carry on (bounded, so it cannot loop).
      if (wanted.current === 'listening' && restarts.current < 20) { restarts.current += 1; try { r.start(); } catch { /* ignore */ } return; }
      if (wanted.current === 'listening') { wanted.current = 'idle'; setState('idle'); stopTimer(); }
    };
    recognition.current = r;
    try { r.start(); } catch { wanted.current = 'error'; setError(dictationMessage('other')); setState('error'); return; }
    wanted.current = 'listening';
    setState('listening');
    stopTimer();
    timer.current = setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= DICTATION_MAX_SECONDS) { wanted.current = 'idle'; release(); setState('idle'); return s + 1; }
        return s + 1;
      });
    }, 1000);
  }, [release]);

  const start = useCallback((lang: string) => { language.current = lang; setError(null); setSeconds(0); restarts.current = 0; begin(); }, [begin]);
  const pause = useCallback(() => { wanted.current = 'paused'; release(); setState('paused'); }, [release]);
  const resume = useCallback(() => { setError(null); begin(); }, [begin]);
  const stop = useCallback(() => { wanted.current = 'idle'; release(); setState('idle'); }, [release]);

  useEffect(() => () => { wanted.current = 'idle'; release(); }, [release]); // leaving the page releases the microphone
  return { supported, state, seconds, interim, error, start, pause, resume, stop };
}
