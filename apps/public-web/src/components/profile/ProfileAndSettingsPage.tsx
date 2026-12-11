import React, { useState } from 'react';

export interface ProfileAndSettingsProps {
  profile: {
    firstName: string;
    lastName: string;
    email: string | null;
    mobileNumber: string | null;
    emailVerified: boolean;
    mobileVerified: boolean;
    countryCode: string;
    city: string;
    preferredLanguage: string;
    timezone: string;
    roles: string[];
  };
  completionPercentage: number;
  activeRole: string;
  onSwitchRole: (role: string) => void;
  onSaveProfile: (patch: Record<string, string>) => Promise<void>;
}

export const ProfileAndSettingsPage: React.FC<ProfileAndSettingsProps> = ({
  profile,
  completionPercentage,
  activeRole,
  onSwitchRole,
  onSaveProfile,
}) => {
  const [firstName, setFirstName] = useState(profile.firstName);
  const [lastName, setLastName] = useState(profile.lastName);
  const [countryCode, setCountryCode] = useState(profile.countryCode);
  const [city, setCity] = useState(profile.city);
  const [language, setLanguage] = useState(profile.preferredLanguage);
  const [timezone, setTimezone] = useState(profile.timezone);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveProfile({
        firstName,
        lastName,
        countryCode,
        city,
        preferredLanguage: language,
        timezone,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {profile.firstName} {profile.lastName}
          </h1>
          <p className="text-sm text-slate-600">
            Profile Completion: <strong>{completionPercentage}%</strong>
          </p>
          <div className="mt-2 h-2 w-48 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full bg-blue-700"
              style={{ width: `${completionPercentage}%` }}
            />
          </div>
        </div>

        {profile.roles.length > 1 && (
          <label className="text-xs font-medium text-slate-700">
            Role Profile Context:
            <select
              value={activeRole}
              onChange={(e) => onSwitchRole(e.target.value)}
              className="ml-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            >
              {profile.roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <form onSubmit={handleSave} className="grid gap-4 rounded-xl border border-slate-200 bg-white p-6 md:grid-cols-2">
        <h2 className="text-lg font-bold text-slate-900 md:col-span-2">Account Settings</h2>
        <input
          value={firstName}
          onChange={(e) => setFirstName(e.target.value)}
          placeholder="First Name"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          value={lastName}
          onChange={(e) => setLastName(e.target.value)}
          placeholder="Last Name"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          value={countryCode}
          onChange={(e) => setCountryCode(e.target.value)}
          placeholder="Country Code (e.g., IN, US, GB)"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder="City"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          placeholder="Preferred Language (e.g., en)"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          value={timezone}
          onChange={(e) => setTimezone(e.target.value)}
          placeholder="Time Zone (e.g., Asia/Kolkata)"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white md:col-span-2"
        >
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </form>
    </div>
  );
};
