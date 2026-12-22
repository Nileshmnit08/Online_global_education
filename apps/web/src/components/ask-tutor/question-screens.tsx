'use client';

import { ArrowLeft, Mic } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Thread, StatusBadge } from '@/components/ask-tutor/thread';
import { useApi } from '@/components/query';
import { AskTutorButton } from '@/components/student/ask-tutor/AskTutorDialog';
import { Button, cx, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import {
  ASK_BASE, ASK_QUESTIONS, TUTOR_QUERIES, STATUS_LABEL, contextLine, listPath,
  type QuestionDetail, type QuestionPage, type QueryStatus, type TutorQueryPage,
} from '@/lib/askTutor';

const TABS: [string, string][] = [['', 'All'], ['NEW', 'New'], ['IN_PROGRESS', 'In progress'], ['RESPONDED', 'Answered'], ['RESOLVED', 'Resolved']];
const ago = (iso: string) => new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });

type Role = 'STUDENT' | 'TUTOR';
const cfg = (role: Role) => role === 'STUDENT'
  ? { base: ASK_QUESTIONS, attach: `${ASK_BASE}/attachments`, home: '/student/questions', title: 'My Questions' }
  : { base: TUTOR_QUERIES, attach: `${TUTOR_QUERIES}/attachments`, home: '/tutor/queries', title: 'Student Queries' };

/** The list of questions: status tabs, filters (tutor), pages. One component for both portals. */
export function QuestionList({ role }: { role: Role }) {
  const c = cfg(role);
  const router = useRouter();
  const sp = useSearchParams();
  const status = sp.get('status') ?? '';
  const page = Math.max(1, Number(sp.get('page') ?? 1) || 1);
  const subjectId = sp.get('subjectId') ?? '';
  const studentId = sp.get('studentId') ?? '';
  const data = useApi<QuestionPage | TutorQueryPage>(listPath(c.base, { status, page, subjectId, studentId }), { keepPrevious: true });
  const go = (patch: Record<string, string>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) { if (v) q.set(k, v); else q.delete(k); }
    if (!('page' in patch)) q.delete('page');
    router.replace(`${c.home}${q.size ? `?${q}` : ''}`);
  };
  const counts = data.data && 'counts' in data.data ? data.data.counts : null;
  const facets = data.data && 'facets' in data.data ? data.data.facets : null;
  const pages = data.data ? Math.max(1, Math.ceil(data.data.total / data.data.pageSize)) : 1;
  return (
    <section className="space-y-4" aria-labelledby="aq-h">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 id="aq-h" className="text-2xl font-bold">{c.title}</h1>
        {role === 'STUDENT' && <AskTutorButton />}
      </div>
      <div role="tablist" aria-label="Filter by status" className="flex gap-1 overflow-x-auto pb-1">
        {TABS.map(([value, label]) => (
          <button key={label} role="tab" type="button" aria-selected={status === value} onClick={() => go({ status: value })}
            className={cx('min-h-11 shrink-0 rounded-lg px-3 text-sm font-semibold', status === value ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200')}>
            {label}{counts && value ? ` (${counts[value as QueryStatus] ?? 0})` : ''}
          </button>
        ))}
      </div>
      {facets && (
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm font-semibold">Subject
            <select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal" value={subjectId} onChange={(e) => go({ subjectId: e.target.value })}>
              <option value="">All subjects</option>
              {facets.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="text-sm font-semibold">Student
            <select className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-normal" value={studentId} onChange={(e) => go({ studentId: e.target.value })}>
              <option value="">All students</option>
              {facets.students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        </div>
      )}
      {data.isLoading ? <LoadingState /> : data.isError ? <ErrorState error={data.error} onRetry={() => void data.refetch()} /> : !data.data?.items.length ? (
        <EmptyState title={status ? `No ${STATUS_LABEL[status as QueryStatus].toLowerCase()} questions` : role === 'STUDENT' ? 'You have not asked a question yet' : 'No student questions yet'}>
          {role === 'STUDENT' ? 'Ask your tutor while you study and their answer will appear here.' : 'Questions from your students will appear here.'}
        </EmptyState>
      ) : (
        <ul className="space-y-2">
          {data.data.items.map((q) => (
            <li key={q.id}>
              <Link href={`${c.home}/${q.id}`} className="block rounded-xl border border-slate-200 bg-white p-3 hover:border-indigo-300 focus-visible:outline-2 focus-visible:outline-indigo-600">
                <div className="flex flex-wrap items-center gap-2">
                  {q.hasUnread && <span className="size-2 rounded-full bg-indigo-600" role="img" aria-label="Unread" />}
                  <StatusBadge status={q.status} />
                  <span className="text-xs text-slate-600">{contextLine(q)}</span>
                  {q.inputMethod === 'VOICE' && <Mic className="size-3.5 text-slate-500" aria-label="Dictated" />}
                </div>
                <p className="mt-1 line-clamp-2 wrap-anywhere text-sm font-medium">{q.preview}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {role === 'STUDENT' ? `To ${q.tutor.name}` : `From ${q.student.name}`} · {ago(q.lastMessageAt)} · {q.replyCount} {q.replyCount === 1 ? 'reply' : 'replies'}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-2">
          <Button type="button" variant="outline" disabled={page <= 1} onClick={() => go({ page: String(page - 1) })}>Previous</Button>
          <span className="text-sm text-slate-600">Page {page} of {pages}</span>
          <Button type="button" variant="outline" disabled={page >= pages} onClick={() => go({ page: String(page + 1) })}>Next</Button>
        </nav>
      )}
    </section>
  );
}

/** One question with its conversation. */
export function QuestionView({ role, id }: { role: Role; id: string }) {
  const c = cfg(role);
  const detail = useApi<QuestionDetail>(`${c.base}/${encodeURIComponent(id)}`, { refetchOnMount: 'always' });
  return (
    <section className="space-y-4">
      <Link href={c.home} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-indigo-700"><ArrowLeft className="size-4" aria-hidden />{c.title}</Link>
      {detail.isLoading ? <LoadingState /> : detail.isError ? <ErrorState error={detail.error} onRetry={() => void detail.refetch()} /> : detail.data && (
        <>
          <h1 className="sr-only">Question</h1>
          <Thread detail={detail.data} role={role} basePath={c.base} attachBase={c.attach} onChanged={() => void detail.refetch()} />
        </>
      )}
    </section>
  );
}
