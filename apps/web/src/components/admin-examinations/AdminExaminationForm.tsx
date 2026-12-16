'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, ErrorState, Field, LoadingState } from '@/components/ui';
import { api } from '@/lib/api';

interface ExamDetailResponse {
  id: string;
  title: string;
  description: string | null;
  courseId: string | null;
  durationMinutes: number;
  startAt: string;
  endAt: string;
  passingMarks: number;
  status: string;
}

export function AdminExaminationForm({ examId }: { examId?: string }) {
  const router = useRouter();
  const isEdit = Boolean(examId);
  const detail = useApi<ExamDetailResponse>(isEdit ? `/api/v1/admin/examinations/${examId}` : null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [courseId, setCourseId] = useState('');
  const [durationMinutes, setDurationMinutes] = useState('60');
  const [startAt, setStartAt] = useState('');
  const [endAt, setEndAt] = useState('');
  const [passingMarks, setPassingMarks] = useState('40');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (detail.data) {
      setTitle(detail.data.title);
      setDescription(detail.data.description ?? '');
      setCourseId(detail.data.courseId ?? '');
      setDurationMinutes(String(detail.data.durationMinutes));
      setStartAt(detail.data.startAt.slice(0, 16));
      setEndAt(detail.data.endAt.slice(0, 16));
      setPassingMarks(String(detail.data.passingMarks));
    }
  }, [detail.data]);

  if (isEdit && detail.isLoading) return <LoadingState label="Loading examination..." />;
  if (isEdit && detail.error) {
    return <ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || undefined,
        ...(isEdit ? {} : courseId.trim() ? { courseId: courseId.trim() } : {}),
        durationMinutes: Number(durationMinutes),
        startAt: new Date(startAt).toISOString(),
        endAt: new Date(endAt).toISOString(),
        passingMarks: Number(passingMarks),
      };

      if (isEdit) {
        await api(`/api/v1/admin/examinations/${examId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        router.push(`/admin/examinations/${examId}`);
      } else {
        const created = await api<{ id: string }>('/api/v1/admin/examinations', {
          method: 'POST',
          body: JSON.stringify({
            ...payload,
            questionItems: [],
          }),
        });
        router.push(`/admin/examinations/${created.id}`);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save examination');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={isEdit ? `/admin/examinations/${examId}` : '/admin/examinations'}
          className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Back
        </Link>
        <h1 className="text-2xl font-bold text-slate-900">
          {isEdit ? 'Edit Examination' : 'Create Examination'}
        </h1>
      </div>

      <Card>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {submitError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {submitError}
            </div>
          )}

          <Field
            label="Examination Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />

          <div>
            <label htmlFor="exam-desc" className="mb-1 block text-sm font-semibold">
              Description / Instructions
            </label>
            <textarea
              id="exam-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm"
            />
          </div>

          {!isEdit && (
            <Field
              label="Course ID (Optional UUID)"
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              placeholder="e.g. 00000000-0000-0000-0000-000000000000"
            />
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field
              label="Duration (Minutes)"
              type="number"
              min={1}
              max={600}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
              required
            />
            <Field
              label="Passing Marks"
              type="number"
              min={0}
              value={passingMarks}
              onChange={(e) => setPassingMarks(e.target.value)}
              required
            />
            <Field
              label="Start Date & Time"
              type="datetime-local"
              value={startAt}
              onChange={(e) => setStartAt(e.target.value)}
              required
            />
            <Field
              label="End Date & Time"
              type="datetime-local"
              value={endAt}
              onChange={(e) => setEndAt(e.target.value)}
              required
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Link
              href={isEdit ? `/admin/examinations/${examId}` : '/admin/examinations'}
              className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </Link>
            <Button type="submit" busy={submitting}>
              {isEdit ? 'Save Changes' : 'Create Examination'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
