'use client';

import { useQueryClient, type Query } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { control, Labelled } from '@/components/admin-courses/shared';
import { useApi } from '@/components/query';
import { Badge } from '@/components/student/badge';
import { cx, EmptyState } from '@/components/ui';
import {
  APPLICATION_PAGE_SIZES, APPLICATIONS_PREFIX, applicantHeadline, applicantName, applicationsPath, completion,
  DECISION_NEEDS_REASON, DECISION_RESULT, decisionsFor, DEFAULT_APPLICATION_PAGE_SIZE, friendlyError, pageCount,
  statusLabel, statusTone, VERIFICATION_FILTERS, withDecision,
  type ApplicationRow, type ApplicationsPage, type Decision,
} from '@/lib/adminQueues';
import { api } from '@/lib/api';
import { day } from '@/lib/oversight';
import { DecisionButton, Pager, QueueBody, useDebounced } from './queue-parts';

const isList = (q: Query) => typeof q.queryKey[1] === 'string' && q.queryKey[1].startsWith(APPLICATIONS_PREFIX + '?');

const QUESTION: Record<Decision, string> = {
  approve: 'Approve this tutor? They can then offer services.',
  reject: 'Reject this application? The reason is recorded.',
  suspend: 'Suspend this tutor? Their services stop being offered. The reason is recorded.',
};
const LABEL: Record<Decision, string> = { approve: 'Approve', reject: 'Reject', suspend: 'Suspend' };

export function TutorVerification() {
  const client = useQueryClient();
  const [status, setStatus] = useState('');
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_APPLICATION_PAGE_SIZE);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  // Applications with a decision in flight. A ref answers "is it already running?" at once; the state redraws the buttons.
  const running = useRef(new Set<string>());
  const [locked, setLocked] = useState<string[]>([]);

  const query = useDebounced(text.trim());
  useEffect(() => { setPage(1); }, [query, status, pageSize]);

  const list = useApi<ApplicationsPage>(applicationsPath({ status, query, page, pageSize }), { keepPrevious: true });
  const data = list.data;
  const pages = data ? pageCount(data.total, data.limit) : 1;

  // A filter that leaves the current page past the end (after a decision removed the last row, say) steps back.
  useEffect(() => {
    if (data && page > pages) setPage(pages);
  }, [data, page, pages]);

  const decide = useCallback(async (row: ApplicationRow, decision: Decision, note: string): Promise<boolean> => {
    if (running.current.has(row.id)) return false;
    running.current.add(row.id);
    setLocked([...running.current]);
    setNotice(null);
    // Stop an older refetch from landing on top of the optimistic change.
    await client.cancelQueries({ predicate: isList });
    const before = client.getQueriesData<ApplicationsPage>({ predicate: isList });
    client.setQueriesData<ApplicationsPage>({ predicate: isList }, (old) => (old ? withDecision(old, row.id, DECISION_RESULT[decision]) : old));
    try {
      await api(`/admin/tutors/${row.id}/${decision}`, { method: 'POST', body: JSON.stringify({ reviewNotes: note || undefined }) });
      setNotice({ ok: true, text: `${applicantName(row)}: ${statusLabel(DECISION_RESULT[decision]).toLowerCase()}.` });
      return true;
    } catch (error) {
      // The server said no (another admin got there first, no permission, offline): put the list back as it was.
      for (const [key, snapshot] of before) client.setQueryData(key, snapshot);
      setNotice({ ok: false, text: friendlyError(error) });
      return false;
    } finally {
      running.current.delete(row.id);
      setLocked([...running.current]);
      // Counts and filters are the server's to say. Only the verification lists refresh, not every query on the page.
      void client.invalidateQueries({ predicate: isList });
    }
  }, [client]);

  const counts = data?.counts;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Tutor applications</h2>
          <p className="text-sm text-slate-600">Check qualifications and documents, then approve, reject or suspend.</p>
        </div>
        <Labelled label="Search by name or email" className="w-full sm:w-72">
          <input type="search" className={control} value={text} maxLength={100} onChange={(e) => setText(e.target.value)} />
        </Labelled>
      </div>

      <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
        {VERIFICATION_FILTERS.map((f) => {
          const n = counts ? counts[f.value || 'ALL'] : undefined;
          return (
            <button
              key={f.value || 'ALL'}
              type="button"
              aria-pressed={status === f.value}
              onClick={() => setStatus(f.value)}
              className={cx('min-h-11 rounded-lg px-3 text-sm font-semibold', status === f.value ? 'bg-slate-900 text-white' : 'border border-slate-300 bg-white')}
            >
              {f.label}
              {n !== undefined && <span className="ml-1.5 rounded-full bg-black/10 px-1.5 text-xs" aria-label={`${n} applications`}>{n}</span>}
            </button>
          );
        })}
      </div>

      {notice && (
        <p role={notice.ok ? 'status' : 'alert'} className={cx('rounded-lg px-3 py-2 text-sm', notice.ok ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900')}>{notice.text}</p>
      )}

      <QueueBody query={list}>
        {(d) => (
          <>
            {d.applications.length ? (
              <ul className="space-y-3">
                {d.applications.map((row) => {
                  const busy = locked.includes(row.id);
                  const options = decisionsFor(row.verificationStatus);
                  const percent = completion(row);
                  return (
                    <li key={row.id} className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{applicantName(row)}</span>
                          <Badge label={statusLabel(row.verificationStatus)} tone={statusTone(row.verificationStatus)} />
                        </div>
                        {row.professionalDisplayName && row.tutorEmail && <div className="break-all text-xs text-slate-600">{row.tutorEmail}</div>}
                        <div className="text-sm text-slate-600">{applicantHeadline(row)}</div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                          <span className="flex items-center gap-1.5">
                            Profile {percent}% complete
                            <span role="progressbar" aria-label="Profile completion" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="inline-block h-1.5 w-20 overflow-hidden rounded bg-slate-200">
                              <span className="block h-full bg-blue-600" style={{ width: `${percent}%` }} />
                            </span>
                          </span>
                          <span>{row.submittedAt ? `Submitted ${day(row.submittedAt)}` : 'Not submitted yet'}</span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-start gap-2">
                        {options.length === 0 && (
                          <span className="text-xs text-slate-500">
                            {row.verificationStatus === 'DRAFT' ? 'The tutor has not submitted this yet.' : 'No decision available.'}
                          </span>
                        )}
                        {options.map((decision) => (
                          <DecisionButton
                            key={decision}
                            label={LABEL[decision]}
                            question={QUESTION[decision]}
                            askNote
                            reasonRequired={DECISION_NEEDS_REASON[decision]}
                            tone={decision === 'approve' ? 'good' : decision === 'reject' ? 'bad' : 'warn'}
                            disabled={busy}
                            onSubmit={(note) => decide(row, decision, note)}
                          />
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState title={query ? 'No applications match your search' : status ? `No ${statusLabel(status).toLowerCase()} applications` : 'No tutor applications yet'}>
                {(query || status) ? 'Try another status or clear the search.' : 'Applications appear here when tutors submit them.'}
              </EmptyState>
            )}
            <Pager page={page} pages={pages} pageSize={pageSize} sizes={APPLICATION_PAGE_SIZES} total={d.total} busy={list.isFetching} onPage={setPage} onSize={setPageSize} />
          </>
        )}
      </QueueBody>
    </div>
  );
}
