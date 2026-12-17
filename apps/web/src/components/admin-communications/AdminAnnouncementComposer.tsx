'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, Field } from '@/components/ui';
import { api } from '@/lib/api';

interface AudienceResponse {
  recipients?: number;
  recipientCount?: number;
}

export function AdminAnnouncementComposer() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState('MEDIUM');
  const [targetType, setTargetType] = useState('ALL_STUDENTS');
  const [publishAt, setPublishAt] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const audience = useApi<AudienceResponse>(
    `/admin/announcements/audience?targetType=${encodeURIComponent(targetType)}`,
  );

  async function saveAnnouncement(publishNow: boolean) {
    setSubmitting(true);
    setError(null);
    try {
      const created = await api<{ id: string }>('/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          message: message.trim(),
          priority,
          targetType,
          ...(publishAt ? { publishAt: new Date(publishAt).toISOString() } : {}),
        }),
      });
      if (publishNow) {
        await api(`/admin/announcements/${created.id}/publish`, {
          method: 'POST',
          body: JSON.stringify(publishAt ? { publishAt: new Date(publishAt).toISOString() } : {}),
        });
      }
      router.push('/admin/communications/messages');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save announcement');
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!confirmed) {
      setError('Please confirm the recipient count before publishing.');
      return;
    }
    void saveAnnouncement(true);
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/communications"
          className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Back to Communication Center
        </Link>
        <h1 className="text-2xl font-bold text-slate-900">Announcement Composer</h1>
      </div>

      <Card>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <Field
            label="Announcement Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
          />

          <div>
            <label htmlFor="ann-msg" className="mb-1 block text-sm font-semibold">
              Message
            </label>
            <textarea
              id="ann-msg"
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              required
              className="w-full rounded-lg border border-slate-300 bg-white p-3 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="ann-priority" className="mb-1 block text-sm font-semibold">
                Priority
              </label>
              <select
                id="ann-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>
            <div>
              <label htmlFor="ann-audience" className="mb-1 block text-sm font-semibold">
                Target Audience
              </label>
              <select
                id="ann-audience"
                value={targetType}
                onChange={(e) => {
                  setTargetType(e.target.value);
                  setConfirmed(false);
                }}
                className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="ALL_STUDENTS">All Students</option>
                <option value="ALL_TUTORS">All Tutors</option>
                <option value="ALL_PARENTS">All Parents</option>
                <option value="ALL_USERS">All Users</option>
              </select>
            </div>
            <Field
              label="Schedule Publish (Optional)"
              type="datetime-local"
              value={publishAt}
              onChange={(e) => setPublishAt(e.target.value)}
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
            <div className="font-semibold text-slate-900">
              Verified Recipient Count:{' '}
              {audience.isLoading
                ? 'Calculating...'
                : audience.error
                  ? 'Unavailable'
                  : (audience.data?.recipients ?? audience.data?.recipientCount ?? 0)}
            </div>
            <label className="mt-2 flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              I confirm sending this announcement to the verified eligible audience above.
            </label>
          </div>

          <div className="flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              busy={submitting}
              onClick={() => void saveAnnouncement(false)}
            >
              Save Draft
            </Button>
            <Button type="submit" busy={submitting}>
              {publishAt ? 'Schedule Announcement' : 'Publish Now'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
