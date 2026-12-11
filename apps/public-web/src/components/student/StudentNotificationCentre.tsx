'use client';

import React, { useEffect, useState } from 'react';

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: string;
  priority: string;
  readAt: string | null;
  createdAt: string;
}

interface AnnouncementItem {
  id: string;
  title: string;
  message: string;
  category: string;
  priority: string;
  publishAt: string | null;
}

interface StudentNotificationCentreProps {
  apiBaseUrl: string;
  accessToken: string;
}

export function StudentNotificationCentre({ apiBaseUrl, accessToken }: StudentNotificationCentreProps) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [category, setCategory] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);

  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  async function loadInbox() {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (unreadOnly) params.set('unreadOnly', 'true');

    const [inboxRes, annRes] = await Promise.all([
      fetch(`${apiBaseUrl}/api/v1/students/me/notifications?${params.toString()}`, {
        headers: authHeaders,
      }),
      fetch(`${apiBaseUrl}/api/v1/students/me/announcements`, { headers: authHeaders }),
    ]);

    if (inboxRes.ok) {
      const json = await inboxRes.json();
      setNotifications(json.data?.notifications ?? []);
      setUnreadCount(json.data?.unreadCount ?? 0);
    }
    if (annRes.ok) {
      const json = await annRes.json();
      setAnnouncements(json.data?.announcements ?? []);
    }
  }

  useEffect(() => {
    void loadInbox();
  }, [category, unreadOnly]);

  async function handleMarkRead(id: string) {
    await fetch(`${apiBaseUrl}/api/v1/students/me/notifications/${id}/read`, {
      method: 'POST',
      headers: authHeaders,
    });
    await loadInbox();
  }

  async function handleMarkAllRead() {
    await fetch(`${apiBaseUrl}/api/v1/students/me/notifications/read-all`, {
      method: 'POST',
      headers: authHeaders,
    });
    await loadInbox();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <header className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Notification Centre{' '}
            <span className="ml-2 rounded-full bg-indigo-100 px-2.5 py-0.5 text-sm text-indigo-800">
              {unreadCount} unread
            </span>
          </h1>
          <p className="text-sm text-slate-600">
            Academic updates, study reminders, security alerts, and announcements.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleMarkAllRead()}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
        >
          Mark all as read
        </button>
      </header>

      <div className="grid gap-6 md:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:col-span-2">
          <div className="mb-4 flex flex-wrap gap-3">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              <option value="">All Categories</option>
              <option value="ACADEMIC">Academic</option>
              <option value="ASSIGNMENT">Assignment</option>
              <option value="EXAMINATION">Examination</option>
              <option value="STUDY_PLANNER">Study Planner</option>
              <option value="SECURITY">Security</option>
            </select>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={unreadOnly}
                onChange={(e) => setUnreadOnly(e.target.checked)}
              />
              Unread only
            </label>
          </div>

          <ul className="space-y-3">
            {notifications.map((n) => (
              <li
                key={n.id}
                className={`rounded-lg border p-3 text-sm ${
                  n.readAt ? 'border-slate-200 bg-white' : 'border-indigo-200 bg-indigo-50/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">{n.title}</div>
                    <p className="mt-1 text-slate-600">{n.message}</p>
                    <div className="mt-1 text-xs text-slate-400">
                      {n.category} · {n.priority}
                    </div>
                  </div>
                  {!n.readAt && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(n.id)}
                      className="rounded bg-indigo-600 px-2.5 py-1 text-xs text-white"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </li>
            ))}
            {notifications.length === 0 && (
              <li className="text-sm text-slate-500">No notifications match your filter.</li>
            )}
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Announcements</h2>
          <ul className="mt-3 space-y-3 text-sm">
            {announcements.map((a) => (
              <li key={a.id} className="rounded-lg bg-slate-50 p-3">
                <div className="font-medium text-slate-900">{a.title}</div>
                <p className="mt-1 text-xs text-slate-600">{a.message}</p>
              </li>
            ))}
            {announcements.length === 0 && (
              <li className="text-slate-500">No active announcements.</li>
            )}
          </ul>
        </section>
      </div>
    </div>
  );
}
