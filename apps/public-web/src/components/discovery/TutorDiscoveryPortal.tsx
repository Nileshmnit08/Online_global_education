'use client';

import React, { useEffect, useState } from 'react';

interface TutorCard {
  tutorId: string;
  seoSlug: string;
  displayName: string;
  headline: string | null;
  experienceYears: number;
  verified: boolean;
  languages: string[];
  teachingFormats: string[];
  startingPriceMinor: number | null;
  currencyCode: string | null;
}

interface TutorDiscoveryPortalProps {
  apiBaseUrl: string;
  accessToken?: string;
}

export function TutorDiscoveryPortal({ apiBaseUrl, accessToken }: TutorDiscoveryPortalProps) {
  const [query, setQuery] = useState('');
  const [teachingFormat, setTeachingFormat] = useState('');
  const [tutors, setTutors] = useState<TutorCard[]>([]);

  async function searchTutors() {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (teachingFormat) params.set('teachingFormat', teachingFormat);
    const res = await fetch(`${apiBaseUrl}/api/v1/discovery/tutors/search?${params.toString()}`);
    if (res.ok) {
      const json = await res.json();
      setTutors(json.data?.tutors ?? []);
    }
  }

  useEffect(() => {
    void searchTutors();
  }, [teachingFormat]);

  async function handleSaveFavourite(tutorId: string) {
    if (!accessToken) return;
    await fetch(`${apiBaseUrl}/api/v1/students/me/favourite-tutors/${tutorId}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-6">
      <header className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-900">Find a Verified Tutor</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void searchTutors();
          }}
          className="mt-4 flex flex-wrap gap-3"
        >
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by tutor name, subject, or expertise..."
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={teachingFormat}
            onChange={(e) => setTeachingFormat(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All Formats</option>
            <option value="LIVE_ONLINE">Live Online</option>
            <option value="HYBRID">Hybrid</option>
            <option value="RECORDED">Recorded</option>
          </select>
          <button
            type="submit"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white"
          >
            Search
          </button>
        </form>
      </header>

      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {tutors.map((t) => (
          <article
            key={t.tutorId}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-slate-900">{t.displayName}</h2>
                {t.verified && (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                    Verified
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-slate-600">{t.headline ?? 'Educator'}</p>
              <p className="mt-2 text-xs text-slate-500">
                Experience: {t.experienceYears} yrs · Languages: {t.languages.join(', ') || '—'}
              </p>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-sm">
              <span className="font-semibold text-slate-900">
                {t.startingPriceMinor !== null && t.currencyCode
                  ? `From ${t.currencyCode} ${(t.startingPriceMinor / 100).toFixed(2)}`
                  : 'Contact for pricing'}
              </span>
              {accessToken && (
                <button
                  type="button"
                  onClick={() => void handleSaveFavourite(t.tutorId)}
                  className="text-xs font-medium text-indigo-600"
                >
                  Save
                </button>
              )}
            </div>
          </article>
        ))}
        {tutors.length === 0 && (
          <p className="text-sm text-slate-500">No published tutors match your search.</p>
        )}
      </section>
    </div>
  );
}
