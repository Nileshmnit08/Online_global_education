'use client';

import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { resumeAt, watchedDelta } from '@/lib/course';
import { Button } from '../ui';

const REPORT_EVERY_SECONDS = 15;

/** Plays a video and reports the seconds actually watched; the API decides when that is enough. */
export function LessonVideo({ lessonId, src, title, position = 0 }: { lessonId: string; src: string; title: string; position?: number }) {
  // A signed link differs on every lesson refetch; swapping it would restart playback.
  const [source, setSource] = useState(src);
  const [start] = useState(position);
  const previous = useRef<number | null>(null);
  const unreported = useRef(0);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  const report = (at: number) => {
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
        videoPositionSeconds: Math.floor(at),
      }),
    }).catch(() => { unreported.current += seconds; });
  };

  if (failed) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
        <p>This video could not be loaded.</p>
        {/* The latest link: a signed one may have expired. */}
        <Button variant="outline" onClick={() => { setSource(src); setFailed(false); setLoading(true); }}>Try again</Button>
      </div>
    );
  }
  return (
    <div>
      {loading && <p role="status" className="mb-1 text-xs text-slate-500">Loading video…</p>}
      <video
        controls preload="metadata" src={source} title={title} className="aspect-video w-full rounded-lg bg-black"
        onError={() => setFailed(true)}
        onLoadedMetadata={(e) => {
          setLoading(false);
          const from = resumeAt(start, e.currentTarget.duration);
          if (from) e.currentTarget.currentTime = from;
        }}
        onSeeking={() => { previous.current = null; }}
        onPause={(e) => report(e.currentTarget.currentTime)}
        onTimeUpdate={(e) => {
          const now = e.currentTarget.currentTime;
          unreported.current += watchedDelta(previous.current, now);
          previous.current = now;
          if (unreported.current >= REPORT_EVERY_SECONDS) report(now);
        }}
      />
    </div>
  );
}
