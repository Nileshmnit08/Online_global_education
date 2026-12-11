'use client';

import React, { useEffect, useState } from 'react';

interface TutorOnboardingPortalProps {
  apiBaseUrl: string;
  accessToken: string;
}

interface TutorProfileBundle {
  profile: {
    professionalDisplayName: string | null;
    headline: string | null;
    verificationStatus: string;
    onboardingStatus: string;
    profileCompletionPercentage: number;
  };
  qualifications: Array<{ id: string; qualificationName: string; institutionName: string }>;
  experiences: Array<{ id: string; organisationName: string; designation: string }>;
  expertise: Array<{ id: string; educationPathwayId: string; subjectId: string }>;
  documents: Array<{ id: string; documentName: string; verificationStatus: string }>;
  completion: { percentage: number; missingItems: string[] };
}

export function TutorOnboardingPortal({ apiBaseUrl, accessToken }: TutorOnboardingPortalProps) {
  const [bundle, setBundle] = useState<TutorProfileBundle | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [headline, setHeadline] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  async function loadProfile() {
    const res = await fetch(`${apiBaseUrl}/api/v1/tutors/me/profile`, { headers: authHeaders });
    if (res.ok) {
      const json = await res.json();
      const data: TutorProfileBundle = json.data;
      setBundle(data);
      setDisplayName(data.profile.professionalDisplayName ?? '');
      setHeadline(data.profile.headline ?? '');
    }
  }

  useEffect(() => {
    void loadProfile();
  }, []);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`${apiBaseUrl}/api/v1/tutors/me/profile`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        professionalDisplayName: displayName,
        headline,
      }),
    });
    if (res.ok) {
      setStatusMessage('Professional profile saved.');
      await loadProfile();
    }
  }

  async function handleSubmit() {
    const res = await fetch(`${apiBaseUrl}/api/v1/tutors/me/submit`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ declarationAccepted: true }),
    });
    const json = await res.json();
    setStatusMessage(
      res.ok
        ? `Submitted for verification (${json.data?.verificationStatus}).`
        : json.error?.message ?? 'Complete required sections before submitting.',
    );
    await loadProfile();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <header className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Tutor Onboarding &amp; Profile</h1>
            <p className="text-sm text-slate-600">
              Verification Status:{' '}
              <span className="font-semibold text-indigo-700">
                {bundle?.profile.verificationStatus ?? 'DRAFT'}
              </span>
            </p>
          </div>
          <div className="text-right text-sm">
            <div className="font-semibold text-slate-900">
              {bundle?.completion.percentage ?? 0}% Complete
            </div>
          </div>
        </div>
      </header>

      <form
        onSubmit={handleSaveProfile}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h2 className="text-lg font-semibold text-slate-900">Professional Information</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Professional display name"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="text"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            placeholder="Professional headline (e.g., Veterinary & Dairy Specialist)"
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="flex gap-3">
          <button
            type="submit"
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white"
          >
            Save Profile
          </button>
          <button
            type="button"
            onClick={() => void handleSubmit()}
            className="rounded-lg border border-emerald-600 px-4 py-2 text-sm font-medium text-emerald-700"
          >
            Submit for Verification
          </button>
        </div>
        {statusMessage && <p className="text-sm text-slate-700">{statusMessage}</p>}
      </form>
    </div>
  );
}
