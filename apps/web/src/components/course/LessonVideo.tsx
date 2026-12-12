'use client';

import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { watchedDelta } from '@/lib/course';

const REPORT_EVERY_SECONDS = 15;

/** Plays a video and reports the seconds actually watched; the API decides when that is enough. */
export function LessonVideo({ lessonId, src, title }: { lessonId: string; src: string; title: string }) {
  // A signed link differs on every lesson refetch; swapping it would restart playback.
  const [source] = useState(src);
  const previous = useRef<number | null>(null);
  const unreported = useRef(0);
  const [failed, setFailed] = useState(false);

  const report = (position: number) => {
    const seconds = Math.floor(unreported.current);
    if (!seconds) return;
    unreported.current -= seconds;
    void api(`/learning/lessons/${encodeURIComponent(lessonId)}/heartbeat`, {
      method: 'POST',
      body: JSON.stringify({
        eventId: crypto.randomUUID(),
        deviceId: 'web-browser',
        occurredAt: new Date().toISOString(),
        deltaWatchedSeconds: seconds,
        videoPositionSeconds: Math.floor(position),
      }),
    }).catch(() => { unreported.current += seconds; });
  };

  if (failed) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">This video could not be loaded. Reload the page to try again.</p>;
  return (
    <video
      controls preload="metadata" src={source} title={title} className="w-full rounded-lg bg-black"
      onError={() => setFailed(true)}
      onSeeking={() => { previous.current = null; }}
      onPause={(e) => report(e.currentTarget.currentTime)}
      onTimeUpdate={(e) => {
        const now = e.currentTarget.currentTime;
        unreported.current += watchedDelta(previous.current, now);
        previous.current = now;
        if (unreported.current >= REPORT_EVERY_SECONDS) report(now);
      }}
    />
  );
}
