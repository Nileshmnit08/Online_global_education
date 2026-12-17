'use client';

import { useQueryClient, type Query } from '@tanstack/react-query';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { control, Labelled } from '@/components/admin-courses/shared';
import { useApi } from '@/components/query';
import { Badge } from '@/components/student/badge';
import { Button, cx, EmptyState } from '@/components/ui';
import {
  actionBody, actionsForItem, actionUrl, friendlyError, QUEUE_VISIBLE_STEP, QUEUES, queueListPath, statusLabel, statusTone, withItemStatus,
  type QueueAction, type QueueConfig, type QueueItem,
} from '@/lib/adminQueues';
import { api } from '@/lib/api';
import { day } from '@/lib/oversight';
import { DecisionButton, QueueBody } from './queue-parts';

const text = (v: unknown) => (typeof v === 'string' ? v : '');

/** What each queue shows for one item. Missing values say so instead of printing an id or a blank. */
function describe(cfg: QueueConfig, i: QueueItem): { title: string; detail?: ReactNode; meta?: string } {
  switch (cfg.id) {
    case 'services':
      return { title: text(i.serviceTitle) || 'Untitled service', meta: statusLabel(text(i.serviceType)) };
    case 'publications':
      return { title: text(i.publicDisplayName) || 'Name not provided yet', meta: text(i.seoSlug) ? `Public page: /${text(i.seoSlug)}` : 'No public page address yet' };
    case 'reviews': {
      const stars = Number(i.overallRating);
      return {
        title: `${text(i.reviewTitle) || 'Review'}${Number.isFinite(stars) ? ` · ${stars} of 5 stars` : ''}`,
        detail: text(i.reviewText) ? <p className="whitespace-pre-line break-words text-sm text-slate-700">{text(i.reviewText)}</p> : undefined,
      };
    }
    case 'leave':
      return { title: `${day(text(i.startDate))} to ${day(text(i.endDate))}`, detail: text(i.leaveReason) ? <p className="break-words text-sm text-slate-700">{text(i.leaveReason)}</p> : undefined };
    case 'moderation':
      return { title: statusLabel(text(i.reportCategory)), detail: text(i.reportDescription) ? <p className="whitespace-pre-line break-words text-sm text-slate-700">{text(i.reportDescription)}</p> : undefined };
  }
}

export function ModerationQueue({ queue }: { queue: QueueConfig['id'] }) {
  const cfg = QUEUES[queue];
  const client = useQueryClient();
  const [status, setStatus] = useState('');
  const [visible, setVisible] = useState(QUEUE_VISIBLE_STEP);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const running = useRef(new Set<string>());
  const [locked, setLocked] = useState<string[]>([]);

  const path = queueListPath(cfg, status);
  const list = useApi<Record<string, unknown>>(path, { keepPrevious: true });
  const isMine = useCallback((q: Query) => typeof q.queryKey[1] === 'string' && (q.queryKey[1] === cfg.path || q.queryKey[1].startsWith(cfg.path + '?')), [cfg.path]);

  const act = useCallback(async (item: QueueItem, action: QueueAction, note: string): Promise<boolean> => {
    const id = cfg.idOf(item);
    if (running.current.has(id)) return false;
    running.current.add(id);
    setLocked([...running.current]);
    setNotice(null);
    await client.cancelQueries({ predicate: isMine });
    const before = client.getQueriesData<Record<string, unknown>>({ predicate: isMine });
    if (action.result) client.setQueriesData<Record<string, unknown>>({ predicate: isMine }, (old) => (old ? withItemStatus(cfg, old, id, action.result!) : old));
    try {
      // Only a read is ever retried automatically. This decision is sent once.
      await api(actionUrl(cfg, action, item), { method: 'POST', body: actionBody(action, note) });
      setNotice({ ok: true, text: `Done: ${action.label.toLowerCase()}.` });
      return true;
    } catch (error) {
      for (const [key, snapshot] of before) client.setQueryData(key, snapshot);
      setNotice({ ok: false, text: friendlyError(error) });
      return false;
    } finally {
      running.current.delete(id);
      setLocked([...running.current]);
      void client.invalidateQueries({ predicate: isMine });
    }
  }, [cfg, client, isMine]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-lg font-bold">{cfg.title}</h2>
        {cfg.statuses.length > 0 && (
          <Labelled label="Show" className="w-full sm:w-64">
            <select className={control} value={status} onChange={(e) => { setStatus(e.target.value); setVisible(QUEUE_VISIBLE_STEP); }}>
              <option value="">Everything</option>
              {cfg.statuses.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
            </select>
          </Labelled>
        )}
      </div>
      {cfg.limitations && <p className="text-xs text-slate-600">{cfg.limitations}</p>}
      {notice && (
        <p role={notice.ok ? 'status' : 'alert'} className={cx('rounded-lg px-3 py-2 text-sm', notice.ok ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900')}>{notice.text}</p>
      )}
      <QueueBody query={list}>
        {(data) => {
          const items = Array.isArray(data[cfg.listKey]) ? (data[cfg.listKey] as QueueItem[]) : [];
          if (!items.length) {
            return (
              <EmptyState title={status ? `No ${cfg.noun}s are ${statusLabel(status).toLowerCase()}` : `No ${cfg.noun}s to look at`}>
                {status ? 'Choose another status to see more.' : 'New ones appear here when they come in.'}
              </EmptyState>
            );
          }
          return (
            <>
              <ul className="space-y-3">
                {items.slice(0, visible).map((item) => {
                  const id = cfg.idOf(item);
                  const current = text(item[cfg.statusKey]);
                  const parts = describe(cfg, item);
                  const busy = locked.includes(id);
                  return (
                    <li key={id} className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{parts.title}</span>
                          <Badge label={statusLabel(current)} tone={statusTone(current)} />
                        </div>
                        {parts.detail}
                        {parts.meta && <div className="text-xs text-slate-600">{parts.meta}</div>}
                      </div>
                      <div className="flex flex-wrap items-start gap-2">
                        {actionsForItem(cfg, current).map((action) => (
                          <DecisionButton
                            key={action.path}
                            label={action.label}
                            question={action.confirm}
                            askNote={!!action.noteKey}
                            reasonRequired={!!action.reason}
                            tone={action.tone}
                            disabled={busy}
                            onSubmit={(note) => act(item, action, note)}
                          />
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ul>
              {visible < items.length && (
                <div className="mt-4 flex items-center gap-3 text-sm">
                  <span>Showing {Math.min(visible, items.length)} of {items.length}</span>
                  <Button variant="outline" onClick={() => setVisible(visible + QUEUE_VISIBLE_STEP)}>Show more</Button>
                </div>
              )}
            </>
          );
        }}
      </QueueBody>
    </div>
  );
}
