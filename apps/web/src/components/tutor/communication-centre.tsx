'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, ClipboardList, History, Receipt, Send } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { Query, useApi } from '@/components/query';
import { EmptyState, ErrorState, LoadingState, cx } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import {
  COMMS_HISTORY, COMMS_LABEL, COMMS_SEND, COMMS_TEMPLATES, STATUS_LABEL, commsExamsPath, commsHistoryPath, commsRecipientsPath,
  fillStudent, statesAmount, type CommsExam, type CommsHistoryPage, type CommsRecipientPage, type CommsSendResponse, type CommsTemplates, type CommsType,
} from '@/lib/tutorDashboard';

const ACTIONS: { type: CommsType; label: string; hint: string; icon: typeof Receipt }[] = [
  { type: 'FEE_REMINDER', label: 'Fee Reminder', hint: 'Remind parents about fee payment', icon: Receipt },
  { type: 'ASSESSMENT_REPORT', label: 'Assessment Report', hint: 'Share a published result', icon: ClipboardList },
  { type: 'CUSTOM', label: 'Custom Notification', hint: 'Write your own message', icon: Bell },
];

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const field = 'w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-indigo-600';

/**
 * Parent & Student Communication Centre. Three actions, one composer. Nothing is requested until a tutor opens an action
 * (templates, students) or the history. Sending is the existing notification service behind one API call: the server
 * decides which parents may be addressed, and this screen only reports what it answered.
 */
export function CommunicationCentre() {
  const [type, setType] = useState<CommsType | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  return (
    <section aria-label="Parent and student communication" className="rounded-2xl border border-indigo-200 bg-linear-to-br from-indigo-50 to-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold">Parent &amp; Student Communication Centre</h2>
          <p className="text-sm text-slate-600">Send reminders and notifications to the parents of your students.</p>
        </div>
        <button
          type="button" aria-pressed={showHistory} onClick={() => setShowHistory((v) => !v)}
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold hover:bg-slate-50"
        >
          <History className="size-4" aria-hidden />Sent history
        </button>
      </div>
      <div role="group" aria-label="Choose what to send" className="mt-3 grid gap-2 sm:grid-cols-3">
        {ACTIONS.map(({ type: t, label, hint, icon: Icon }) => (
          <button
            key={t} type="button" aria-pressed={type === t} onClick={() => setType(type === t ? null : t)}
            className={cx('flex min-h-14 items-center gap-3 rounded-xl border p-3 text-left transition', type === t ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-indigo-200 bg-white hover:border-indigo-400')}
          >
            <Icon className="size-5 shrink-0" aria-hidden />
            <span className="min-w-0"><span className="block text-sm font-semibold">{label}</span><span className={cx('block text-xs', type === t ? 'text-indigo-100' : 'text-slate-600')}>{hint}</span></span>
          </button>
        ))}
      </div>
      {type && <Composer key={type} type={type} onClose={() => setType(null)} />}
      {showHistory && <HistoryList />}
    </section>
  );
}

function Composer({ type, onClose }: { type: CommsType; onClose: () => void }) {
  const uid = useId();
  const { user } = useSession();
  const client = useQueryClient();
  const templates = useApi<CommsTemplates>(COMMS_TEMPLATES, { staleTime: 5 * 60_000 });
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<Map<string, string | null>>(new Map());
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [examId, setExamId] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const recipients = useApi<CommsRecipientPage>(commsRecipientsPath(q, page), { keepPrevious: true });
  const first = [...picked.keys()][0] ?? null;
  const exams = useApi<CommsExam[]>(type === 'ASSESSMENT_REPORT' && first ? commsExamsPath(first) : null);

  const text = message ?? (type === 'FEE_REMINDER' ? templates.data?.feeTemplates[0]?.message ?? '' : '');
  const heading = title || (type === 'FEE_REMINDER' ? templates.data?.feeTemplates[0]?.title ?? '' : '');
  const exam = exams.data?.find((e) => e.examinationId === examId);
  const studentIds = [...picked.keys()];
  const firstName = first ? picked.get(first) ?? null : null;
  const bulk = studentIds.length > 1;

  // A new request ID whenever anything the tutor can change changes, so a corrected message is never mistaken for a repeat
  // of a failed one. A retry with nothing changed keeps the ID, and the server then sends nothing twice.
  const requestId = useMemo(() => crypto.randomUUID(), [type, studentIds.join(), heading, text, examId]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = useMutation({
    mutationFn: () => api<CommsSendResponse>(COMMS_SEND, {
      method: 'POST',
      body: JSON.stringify({
        type, studentIds, requestId, confirmBulk: bulk ? confirmed : undefined,
        title: heading || undefined, message: text || undefined, examinationId: type === 'ASSESSMENT_REPORT' ? examId : undefined,
      }),
    }),
    onSuccess: () => { void client.invalidateQueries({ predicate: (q) => q.queryKey[0] === user?.id && String(q.queryKey[1]).startsWith(COMMS_HISTORY) }); },
  });

  const problem =
    studentIds.length === 0 ? 'Choose at least one student.'
    : type === 'CUSTOM' && (!heading.trim() || !text.trim()) ? 'A custom notification needs a title and a message.'
    : type === 'FEE_REMINDER' && !text.trim() ? 'Write the reminder text.'
    : type === 'FEE_REMINDER' && statesAmount(`${heading} ${text}`) ? 'Fee reminders cannot state an amount: outstanding amounts are not available to tutors.'
    : type === 'ASSESSMENT_REPORT' && !examId ? 'Choose a published assessment.'
    : bulk && !confirmed ? 'Confirm the bulk send.'
    : null;
  const limits = templates.data?.limits;

  const toggle = (id: string, name: string | null) => {
    send.reset();
    setConfirmed(false);
    setExamId('');
    setPicked((m) => { const n = new Map(m); if (n.has(id)) n.delete(id); else if (n.size < (limits?.maxStudents ?? 50)) n.set(id, name); return n; });
  };

  if (send.data) {
    return (
      <div role="status" className="mt-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
        <p className="font-semibold">
          {send.data.summary.delivered} delivered{send.data.summary.alreadySent ? `, ${send.data.summary.alreadySent} already sent` : ''}
          {send.data.summary.skipped ? `, ${send.data.summary.skipped} not sent` : ''}{send.data.summary.suppressed ? `, ${send.data.summary.suppressed} turned off by the parent` : ''}
          {send.data.summary.failed ? `, ${send.data.summary.failed} failed` : ''}.
        </p>
        <ul className="mt-2 space-y-1">
          {send.data.results.map((r) => (
            <li key={`${r.studentId}${r.guardianUserId}`} className="text-xs text-slate-700">
              <span className="font-semibold">{picked.get(r.studentId) ?? 'Student'}</span>: {STATUS_LABEL[r.status]}{r.failureReason && r.status !== 'DELIVERED' ? ` (${r.failureReason})` : ''}
            </li>
          ))}
        </ul>
        <button type="button" onClick={onClose} className="mt-3 min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50">Done</button>
      </div>
    );
  }

  return (
    <form
      aria-label={COMMS_LABEL[type]} className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-white p-3"
      onSubmit={(e) => { e.preventDefault(); if (!problem) send.mutate(); }}
    >
      <fieldset className="min-w-0">
        <legend className="text-sm font-semibold">Students ({studentIds.length} selected{limits ? `, up to ${limits.maxStudents}` : ''})</legend>
        <label htmlFor={`${uid}-q`} className="sr-only">Search students</label>
        <input id={`${uid}-q`} type="search" value={q} maxLength={100} placeholder="Search by name" onChange={(e) => { setQ(e.target.value); setPage(1); }} className={cx(field, 'mt-1')} />
        <div className="mt-2">
          <Query query={recipients}>
            {(p) => p.items.length ? (
              <>
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {p.items.map((s) => {
                    const label = s.name ?? `Student ${s.studentId.slice(0, 8)}`;
                    const off = s.eligibleParents === 0;
                    return (
                      <li key={s.studentId} className="flex items-center gap-3 px-3 py-2 text-sm">
                        <input
                          id={`${uid}-${s.studentId}`} type="checkbox" className="size-5" checked={picked.has(s.studentId)} disabled={off && !picked.has(s.studentId)}
                          onChange={() => toggle(s.studentId, s.name)}
                        />
                        <label htmlFor={`${uid}-${s.studentId}`} className="min-w-0 flex-1 truncate">{label}</label>
                        <span className={cx('text-xs', off ? 'text-amber-700' : 'text-slate-600')}>{off ? 'No parent can be messaged' : `${s.eligibleParents} parent${s.eligibleParents === 1 ? '' : 's'}`}</span>
                      </li>
                    );
                  })}
                </ul>
                {p.total > p.pageSize && (
                  <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                    <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="min-h-9 rounded-lg border border-slate-300 px-3 disabled:opacity-50">Previous</button>
                    <span>Page {p.page} of {Math.ceil(p.total / p.pageSize)}</span>
                    <button type="button" disabled={page * p.pageSize >= p.total} onClick={() => setPage(page + 1)} className="min-h-9 rounded-lg border border-slate-300 px-3 disabled:opacity-50">Next</button>
                  </div>
                )}
              </>
            ) : <EmptyState title={q ? 'No student matches this search' : 'No students are assigned to you yet'} />}
          </Query>
        </div>
      </fieldset>

      {type === 'ASSESSMENT_REPORT' && (
        <div>
          <label htmlFor={`${uid}-exam`} className="text-sm font-semibold">Published assessment</label>
          {!first ? <p className="text-xs text-slate-600">Choose a student first.</p> : exams.isError ? <ErrorState message={exams.error.message} onRetry={() => void exams.refetch()} />
            : !exams.data ? <LoadingState /> : exams.data.length === 0 ? <p className="text-xs text-slate-600">This student has no published results.</p> : (
              <select id={`${uid}-exam`} value={examId} onChange={(e) => setExamId(e.target.value)} className={field}>
                <option value="">Select…</option>
                {exams.data.map((x) => <option key={x.examinationId} value={x.examinationId}>{x.title}: {x.marksObtained}/{x.totalMarks} ({x.percentage}%)</option>)}
              </select>
            )}
          <p className="mt-1 text-xs text-slate-600">Only the score of a published result is shared: never answers, the answer key or private notes. A student without a published result for this assessment is skipped.</p>
        </div>
      )}

      <div>
        <label htmlFor={`${uid}-t`} className="text-sm font-semibold">Title{type === 'CUSTOM' ? '' : ' (optional)'}</label>
        <input id={`${uid}-t`} value={heading} maxLength={limits?.titleMax ?? 120} onChange={(e) => setTitle(e.target.value)} className={field} />
      </div>
      <div>
        <label htmlFor={`${uid}-m`} className="text-sm font-semibold">{type === 'ASSESSMENT_REPORT' ? 'Note to add (optional)' : 'Message'}</label>
        <textarea id={`${uid}-m`} rows={4} value={text} maxLength={limits?.messageMax ?? 1000} onChange={(e) => setMessage(e.target.value)} className={field} />
        <p className="text-xs text-slate-600">
          {text.length}/{limits?.messageMax ?? 1000}.{type === 'CUSTOM' || type === 'FEE_REMINDER' ? ' {student} is replaced by the student’s name.' : ''}
        </p>
      </div>
      {type === 'FEE_REMINDER' && (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
          {templates.data?.fees.reason ?? 'Fee reminders carry no amount.'} Payments cannot be changed from here.
        </p>
      )}
      <p className="text-xs text-slate-600">
        Delivered to the parent’s in-app inbox{templates.data?.channels.push ? `; push: ${templates.data.channels.push.toLowerCase()}` : ''}. Email is {templates.data?.channels.email === 'NOT_CONFIGURED' ? 'not configured yet, so no email is sent' : 'not used'}.
        Parents who turned this category off, or who have not allowed notifications, are not messaged.
      </p>

      {studentIds.length > 0 && (
        <div aria-label="Preview" className="rounded-lg border border-dashed border-indigo-300 bg-indigo-50 p-3 text-sm">
          <p className="text-xs font-bold text-indigo-800 uppercase">Preview</p>
          <p className="font-semibold">{type === 'ASSESSMENT_REPORT' ? heading || `Assessment result: ${exam?.title ?? '…'}` : heading}</p>
          <p className="wrap-anywhere whitespace-pre-line">
            {type === 'ASSESSMENT_REPORT'
              ? `${firstName ?? 'Your child'} scored ${exam ? `${exam.marksObtained} out of ${exam.totalMarks} (${exam.percentage}%) in ${exam.title}.` : '…'}${text ? ` ${text}` : ''}`
              : fillStudent(text, firstName)}
          </p>
        </div>
      )}

      {bulk && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-5" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          <span>I confirm sending this to the parents of {studentIds.length} students.</span>
        </label>
      )}
      {send.isError && <p role="alert" className="text-sm text-red-700">{send.error.message}</p>}
      {problem && studentIds.length > 0 && <p className="text-xs text-slate-600">{problem}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={!!problem || send.isPending} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
          <Send className="size-4" aria-hidden />{send.isPending ? 'Sending…' : send.isError ? 'Try again' : 'Send'}
        </button>
        <button type="button" onClick={onClose} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50">Cancel</button>
      </div>
    </form>
  );
}

function HistoryList() {
  const [page, setPage] = useState(1);
  const history = useApi<CommsHistoryPage>(commsHistoryPath(page), { keepPrevious: true, staleTime: 10_000 });
  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3" aria-label="Sent history">
      <Query query={history}>
        {(h) => h.items.length ? (
          <>
            <ul className="space-y-2">
              {h.items.map((i) => (
                <li key={i.id} className="rounded-lg border border-slate-200 p-2 text-sm">
                  <p className="font-semibold">{COMMS_LABEL[i.category]} · {i.studentName}</p>
                  <p className="text-xs text-slate-600">{when(i.sentAt)} · {i.channel === 'IN_APP' ? 'In-app' : i.channel} · {STATUS_LABEL[i.status]}{i.failureReason && i.status !== 'DELIVERED' ? ` (${i.failureReason})` : ''}</p>
                </li>
              ))}
            </ul>
            {h.total > h.pageSize && (
              <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="min-h-9 rounded-lg border border-slate-300 px-3 disabled:opacity-50">Newer</button>
                <span>Page {h.page} of {Math.ceil(h.total / h.pageSize)}</span>
                <button type="button" disabled={page * h.pageSize >= h.total} onClick={() => setPage(page + 1)} className="min-h-9 rounded-lg border border-slate-300 px-3 disabled:opacity-50">Older</button>
              </div>
            )}
          </>
        ) : <EmptyState title="You have not sent anything yet" />}
      </Query>
    </div>
  );
}
