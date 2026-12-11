'use client';

import React, { useEffect, useState } from 'react';

interface StudyActivityItem {
  id: string;
  title: string;
  activityType: string;
  priority: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  activityStatus: string;
}

interface LearningGoalItem {
  id: string;
  title: string;
  goalType: string;
  currentValue: number;
  targetValue: number;
  measurementUnit: string;
  goalStatus: string;
}

interface ActivityEventItem {
  id: string;
  eventType: string;
  eventTitle: string;
  occurredAt: string;
}

interface StudentStudyPlannerProps {
  apiBaseUrl: string;
  accessToken: string;
}

export function StudentStudyPlanner({ apiBaseUrl, accessToken }: StudentStudyPlannerProps) {
  const [view, setView] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('WEEKLY');
  const [activities, setActivities] = useState<StudyActivityItem[]>([]);
  const [goals, setGoals] = useState<LearningGoalItem[]>([]);
  const [events, setEvents] = useState<ActivityEventItem[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [timerPaused, setTimerPaused] = useState(false);
  const [activeSeconds, setActiveSeconds] = useState(0);
  const [newTitle, setNewTitle] = useState('');

  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  async function loadAll(selectedView = view) {
    const [planRes, goalsRes, eventsRes] = await Promise.all([
      fetch(`${apiBaseUrl}/api/v1/students/me/study-plan?view=${selectedView}`, {
        headers: authHeaders,
      }),
      fetch(`${apiBaseUrl}/api/v1/students/me/learning-goals`, { headers: authHeaders }),
      fetch(`${apiBaseUrl}/api/v1/students/me/learning-activity`, { headers: authHeaders }),
    ]);
    if (planRes.ok) {
      const json = await planRes.json();
      setActivities(json.data?.activities ?? []);
    }
    if (goalsRes.ok) {
      const json = await goalsRes.json();
      setGoals(json.data?.goals ?? []);
    }
    if (eventsRes.ok) {
      const json = await eventsRes.json();
      setEvents(json.data?.events ?? []);
    }
  }

  useEffect(() => {
    void loadAll(view);
  }, [view]);

  useEffect(() => {
    if (!activeSessionId || timerPaused) return;
    const id = setInterval(() => setActiveSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [activeSessionId, timerPaused]);

  async function handleCreateActivity(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const start = new Date();
    const end = new Date(start.getTime() + 45 * 60 * 1000);
    await fetch(`${apiBaseUrl}/api/v1/students/me/study-activities`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        title: newTitle.trim(),
        activityType: 'SELF_STUDY',
        priority: 'MEDIUM',
        scheduledStartAt: start.toISOString(),
        scheduledEndAt: end.toISOString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      }),
    });
    setNewTitle('');
    await loadAll();
  }

  async function handleComplete(id: string) {
    await fetch(`${apiBaseUrl}/api/v1/students/me/study-activities/${id}/complete`, {
      method: 'POST',
      headers: authHeaders,
    });
    await loadAll();
  }

  async function handleSkip(id: string) {
    await fetch(`${apiBaseUrl}/api/v1/students/me/study-activities/${id}/skip`, {
      method: 'POST',
      headers: authHeaders,
    });
    await loadAll();
  }

  async function handleStartTimer() {
    const res = await fetch(`${apiBaseUrl}/api/v1/students/me/study-sessions/start`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({}),
    });
    if (res.ok) {
      const json = await res.json();
      setActiveSessionId(json.data?.id ?? null);
      setActiveSeconds(0);
      setTimerPaused(false);
    }
  }

  async function handleStopTimer() {
    if (!activeSessionId) return;
    await fetch(`${apiBaseUrl}/api/v1/students/me/study-sessions/${activeSessionId}/stop`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ activeDurationSeconds: activeSeconds }),
    });
    setActiveSessionId(null);
    setTimerPaused(false);
    await loadAll();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <header className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Study Planner &amp; Personal Goals</h1>
          <p className="text-sm text-slate-600">
            Plan self-study sessions, track focus time, and monitor personal learning goals.
          </p>
        </div>
        <div className="flex gap-2">
          {(['DAILY', 'WEEKLY', 'MONTHLY'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${
                view === v ? 'bg-indigo-600 text-white' : 'border border-slate-300 text-slate-700'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </header>

      <div className="grid gap-6 md:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:col-span-2">
          <h2 className="text-lg font-semibold text-slate-900">Planned Activities ({view})</h2>
          <form onSubmit={handleCreateActivity} className="mt-3 flex gap-2">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Add study activity (e.g., Revise Rumen Structure)"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white"
            >
              Add
            </button>
          </form>

          <ul className="mt-4 space-y-2">
            {activities.map((a) => (
              <li
                key={a.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-sm"
              >
                <div>
                  <div className="font-medium text-slate-900">{a.title}</div>
                  <div className="text-xs text-slate-500">
                    {a.activityType} · {a.priority} · {a.activityStatus}
                  </div>
                </div>
                {a.activityStatus === 'PLANNED' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handleComplete(a.id)}
                      className="rounded bg-emerald-600 px-2.5 py-1 text-xs text-white"
                    >
                      Complete
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSkip(a.id)}
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-700"
                    >
                      Skip
                    </button>
                  </div>
                )}
              </li>
            ))}
            {activities.length === 0 && (
              <li className="text-sm text-slate-500">No study activities scheduled in this range.</li>
            )}
          </ul>
        </section>

        <section className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">Study Timer</h2>
            <p className="mt-2 text-3xl font-bold text-indigo-700">
              {Math.floor(activeSeconds / 60)}m {activeSeconds % 60}s
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {!activeSessionId ? (
                <button
                  type="button"
                  onClick={() => void handleStartTimer()}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white"
                >
                  Start Session
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setTimerPaused((p) => !p)}
                    className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    {timerPaused ? 'Resume' : 'Pause'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleStopTimer()}
                    className="rounded-lg bg-rose-600 px-3 py-2 text-sm text-white"
                  >
                    Stop &amp; Save
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">Personal Learning Goals</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {goals.map((g) => (
                <li key={g.id} className="rounded-lg bg-slate-50 p-2.5">
                  <div className="flex justify-between font-medium">
                    <span>{g.title}</span>
                    <span>
                      {g.currentValue}/{g.targetValue} {g.measurementUnit}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">{g.goalStatus}</div>
                </li>
              ))}
              {goals.length === 0 && <li className="text-slate-500">No learning goals yet.</li>}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900">Recent Activity</h2>
            <ul className="mt-3 space-y-2 text-xs text-slate-600">
              {events.slice(0, 6).map((ev) => (
                <li key={ev.id} className="rounded bg-slate-50 p-2">
                  {ev.eventTitle}
                </li>
              ))}
              {events.length === 0 && <li>No recorded study activity yet.</li>}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
