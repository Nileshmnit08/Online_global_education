'use client';

import { ArrowLeft, Lock, Paperclip } from 'lucide-react';
import Link from 'next/link';
import { useApi } from '@/components/query';
import { Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';

interface SubmissionDetailData {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  dueAt: string;
  maximumMarks: number;
  readOnly: boolean;
  student: {
    id: string;
    studentCode: string | null;
    name: string;
    email: string | null;
    accountStatus: string | null;
  };
  attemptNumber: number;
  submissionStatus: string;
  isSubmitted: boolean;
  submittedAt: string | null;
  isLate: boolean;
  writtenAnswer: string | null;
  submissionComments: string | null;
  attachments: Array<{
    id: string;
    resourceId: string;
    fileCategory: string;
    displayName: string;
  }>;
  attemptHistory: Array<{
    id: string;
    attemptNumber: number;
    submissionStatus: string;
    submittedAt: string | null;
    isLate: boolean;
  }>;
  evaluation: {
    status: string;
    releasedMarks: number | null;
    percentage: number | null;
    tutorFeedback: string | null;
    evaluatedAt: string | null;
    publishedAt: string | null;
  };
  correctionHistory: Array<{
    id: string;
    evaluatorId: string;
    revisionInstructions: string;
    status: string;
    requestedAt: string;
    resolvedAt: string | null;
  }>;
}

export function AdminSubmissionDetail({
  assignmentId,
  submissionId,
}: {
  assignmentId: string;
  submissionId: string;
}) {
  const { data, isLoading, error, refetch } = useApi<SubmissionDetailData>(
    `/api/v1/admin/assignments/${assignmentId}/submissions/${submissionId}`,
  );

  if (isLoading) return <LoadingState label="Loading submission details..." />;
  if (error) return <ErrorState message={error.message} onRetry={() => void refetch()} />;
  if (!data) return <EmptyState title="Submission not found" />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href={`/admin/assignments/${assignmentId}/submissions`}
            className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            Back to Submissions
          </Link>
          <h1 className="text-2xl font-bold text-slate-900">
            {data.assignmentTitle} — Attempt #{data.attemptNumber}
          </h1>
          <p className="text-sm text-slate-600">
            Student: {data.student.name} ({data.student.studentCode ?? data.student.id})
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
          <Lock className="size-3.5" aria-hidden />
          Read-Only Admin View
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card title="Student & Submission Info">
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="text-xs text-slate-500">Student</dt>
              <dd className="font-semibold">{data.student.name}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Email</dt>
              <dd>{data.student.email ?? '-'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Status</dt>
              <dd className="font-semibold">
                {data.submissionStatus} {data.isLate ? '(Late)' : ''}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Submitted At</dt>
              <dd>
                {data.submittedAt ? new Date(data.submittedAt).toLocaleString() : 'Draft (Not submitted)'}
              </dd>
            </div>
          </dl>
        </Card>

        <Card title="Evaluation & Released Marks" className="lg:col-span-2">
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-slate-500">Evaluation Status</dt>
              <dd className="font-semibold">{data.evaluation.status}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Released Marks</dt>
              <dd className="font-semibold">
                {data.evaluation.releasedMarks !== null
                  ? `${data.evaluation.releasedMarks} / ${data.maximumMarks} (${data.evaluation.percentage ?? 0}%)`
                  : 'Not released yet'}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs text-slate-500">Tutor Feedback</dt>
              <dd className="mt-1 whitespace-pre-wrap rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs text-slate-700">
                {data.evaluation.tutorFeedback || 'No published tutor feedback yet.'}
              </dd>
            </div>
          </dl>
        </Card>
      </div>

      <Card title="Submitted Answer & Attachments">
        <div className="space-y-4 text-sm">
          <div>
            <h3 className="font-semibold text-slate-900">Written Answer</h3>
            <div className="mt-1 whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-800">
              {data.writtenAnswer || 'No written answer submitted.'}
            </div>
          </div>
          {data.submissionComments && (
            <div>
              <h3 className="font-semibold text-slate-900">Student Comments</h3>
              <p className="mt-1 text-slate-700">{data.submissionComments}</p>
            </div>
          )}
          <div>
            <h3 className="font-semibold text-slate-900">Attachments ({data.attachments.length})</h3>
            {data.attachments.length === 0 ? (
              <p className="mt-1 text-xs text-slate-500">No attachments.</p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {data.attachments.map((file) => (
                  <li
                    key={file.id}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs"
                  >
                    <Paperclip className="size-3.5 text-slate-500" aria-hidden />
                    <span className="font-semibold">{file.displayName}</span>
                    <span className="text-slate-500">({file.fileCategory})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Attempt History">
          {data.attemptHistory.length === 0 ? (
            <EmptyState title="No attempt history" />
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {data.attemptHistory.map((att) => (
                <li key={att.id} className="flex items-center justify-between py-2">
                  <div>
                    <Link
                      href={`/admin/assignments/${assignmentId}/submissions/${att.id}`}
                      className="font-semibold text-blue-700 hover:underline"
                    >
                      Attempt #{att.attemptNumber}
                    </Link>
                    <span className="ml-2 text-slate-600">{att.submissionStatus}</span>
                  </div>
                  <span className="text-slate-500">
                    {att.submittedAt ? new Date(att.submittedAt).toLocaleString() : 'In progress'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Correction History">
          {data.correctionHistory.length === 0 ? (
            <EmptyState title="No correction requests" />
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {data.correctionHistory.map((rev) => (
                <li key={rev.id} className="space-y-1 py-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{rev.status}</span>
                    <span className="text-slate-500">
                      {new Date(rev.requestedAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-slate-700">{rev.revisionInstructions}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
