'use client';

import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import type { AssignmentDetail, Attempt, eligibility } from '@/lib/assignment';
import { Button } from '../ui';
import { FileUpload, type UploadItem } from './FileUpload';

type Eligibility = ReturnType<typeof eligibility>;

/** Write and attach, review, then submit. Success is reported only from the API's answer. */
export function SubmissionForm({ assignment, state, onSubmitted, onSaved }: {
  assignment: AssignmentDetail;
  state: Eligibility;
  onSubmitted: (attempt: Attempt) => void;
  onSaved: () => void;
}) {
  const draft = state.draft;
  const [answer, setAnswer] = useState(draft?.writtenAnswer ?? '');
  const [comments, setComments] = useState(draft?.submissionComments ?? '');
  const [files, setFiles] = useState<UploadItem[]>(() => (draft?.files ?? []).map((f) => ({
    key: f.resourceId, name: f.displayName, category: f.fileCategory, status: 'done', progress: 100, resourceId: f.resourceId,
  })));
  const [reviewing, setReviewing] = useState(false);

  const attached = files.filter((f) => f.status === 'done');
  const unfinished = files.length - attached.length;
  const hasContent = !!answer.trim() || attached.length > 0;

  const saveDraft = () => api<Attempt>(`/assignments/${encodeURIComponent(assignment.id)}/submissions`, {
    method: 'POST',
    body: JSON.stringify({
      writtenAnswer: answer,
      submissionComments: comments,
      files: attached.map((f, i) => ({ resourceId: f.resourceId, fileCategory: f.category, displayName: f.name.slice(0, 255), sequenceNumber: i + 1 })),
    }),
  });
  // Buttons disable only after a re-render, so a double click needs a lock that is set at once.
  const sending = useRef(false);
  const once = (send: () => void) => {
    if (sending.current) return;
    sending.current = true;
    send();
  };
  const release = () => { sending.current = false; };
  const save = useMutation({ mutationFn: saveDraft, onSuccess: onSaved, onSettled: release });
  const submit = useMutation({
    mutationFn: async () => {
      const saved = await saveDraft();
      return api<Attempt>(`/assignments/submissions/${encodeURIComponent(saved.id)}/submit`, { method: 'POST' });
    },
    onSuccess: onSubmitted,
    onSettled: release,
  });
  const busy = save.isPending || submit.isPending;

  if (reviewing) {
    return (
      <div className="space-y-3">
        <h3 className="text-base font-bold">Check before you submit</h3>
        <dl className="space-y-2 text-sm">
          <div><dt className="text-xs text-slate-500">Assignment</dt><dd className="font-semibold">{assignment.title} (attempt {state.attempt})</dd></div>
          <div><dt className="text-xs text-slate-500">Files</dt><dd>{attached.length ? attached.map((f) => <p key={f.key} className="break-all">{f.name}</p>) : 'None'}</dd></div>
          <div><dt className="text-xs text-slate-500">Written answer</dt><dd className="max-h-60 overflow-y-auto break-words whitespace-pre-wrap">{answer.trim() || 'None'}</dd></div>
          {comments.trim() && <div><dt className="text-xs text-slate-500">Comment for your tutor</dt><dd className="break-words whitespace-pre-wrap">{comments}</dd></div>}
        </dl>
        {state.late && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">The deadline has passed. This will be recorded as late.</p>}
        <p className="text-sm text-slate-600">A submitted attempt cannot be changed.</p>
        {submit.isError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Not submitted. {submit.error.message}</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="accent" busy={submit.isPending} onClick={() => once(() => submit.mutate())}>Confirm submission</Button>
          <Button variant="outline" disabled={submit.isPending} onClick={() => setReviewing(false)}>Back to editing</Button>
        </div>
      </div>
    );
  }

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit.reset(); setReviewing(true); }}>
      <div>
        <label htmlFor="written-answer" className="mb-1 block text-sm font-semibold">Written answer</label>
        <textarea id="written-answer" value={answer} onChange={(e) => { setAnswer(e.target.value); save.reset(); }} maxLength={50000} rows={8}
          className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm" />
      </div>
      <FileUpload assignmentId={assignment.id} items={files} onChange={setFiles} />
      <div>
        <label htmlFor="submission-comment" className="mb-1 block text-sm font-semibold">Comment for your tutor (optional)</label>
        <textarea id="submission-comment" value={comments} onChange={(e) => { setComments(e.target.value); save.reset(); }} maxLength={2000} rows={2}
          className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm" />
      </div>
      {unfinished > 0 && <p className="text-xs text-amber-800">Wait for uploads to finish, or remove the files that failed.</p>}
      {save.isSuccess && <p role="status" className="text-sm font-semibold text-green-700">Draft saved. It has not been submitted.</p>}
      {save.isError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">Draft not saved. {save.error.message}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="accent" disabled={busy || !hasContent || unfinished > 0}>Review and submit</Button>
        <Button type="button" variant="outline" busy={save.isPending} disabled={busy || unfinished > 0} onClick={() => once(() => save.mutate())}>Save draft</Button>
      </div>
    </form>
  );
}
