import React, { useState } from 'react';

export interface PathwayItem {
  id: string;
  pathwayName: string;
  pathwayType: string;
}

export interface StudentOnboardingWizardProps {
  initialStepIndex?: number;
  pathways: PathwayItem[];
  existingEnrolmentsCount: number;
  onSaveStep: (
    stepCode: string,
    stepStatus: 'IN_PROGRESS' | 'COMPLETED',
    payload: Record<string, unknown>,
    completeOnboarding?: boolean,
  ) => Promise<void>;
}

const STEPS = [
  { code: 'BASIC_PROFILE', label: 'Basic Profile' },
  { code: 'EDUCATION_PATHWAY', label: 'Education Pathway' },
  { code: 'ACADEMIC_CONTEXT', label: 'Academic Context' },
  { code: 'ENROLMENT', label: 'Enrolment' },
  { code: 'LEARNING_PREFERENCES', label: 'Learning Preferences' },
  { code: 'REVIEW_COMPLETE', label: 'Review & Complete' },
];

export const StudentOnboardingWizard: React.FC<StudentOnboardingWizardProps> = ({
  initialStepIndex = 0,
  pathways,
  existingEnrolmentsCount,
  onSaveStep,
}) => {
  const [stepIdx, setStepIdx] = useState(initialStepIndex);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [pathwayId, setPathwayId] = useState(pathways[0]?.id ?? '');
  const [learningFormat, setLearningFormat] = useState('HYBRID');
  const [studyTime, setStudyTime] = useState('EVENING');
  const [completed, setCompleted] = useState(false);

  const current = STEPS[stepIdx];

  if (completed) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center">
        <h2 className="text-xl font-bold text-emerald-800">Onboarding Complete</h2>
        <p className="mt-2 text-sm text-emerald-700">
          Your personalised learning dashboard is ready.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 rounded-xl border border-slate-200 bg-white p-6">
      <div>
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold text-slate-900">Student Onboarding</h1>
          <span className="text-xs font-semibold text-blue-700">
            Step {stepIdx + 1} of {STEPS.length}: {current.label}
          </span>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full bg-blue-700 transition-all"
            style={{ width: `${((stepIdx + 1) / STEPS.length) * 100}%` }}
          />
        </div>
      </div>

      {current.code === 'BASIC_PROFILE' && (
        <div className="grid gap-3 md:grid-cols-2">
          <input
            placeholder="First Name"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            placeholder="Last Name"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      )}

      {current.code === 'EDUCATION_PATHWAY' && (
        <div className="space-y-2">
          {pathways.map((p) => (
            <label key={p.id} className="flex items-center gap-2 rounded-lg border p-3 text-sm">
              <input
                type="radio"
                name="pathway"
                checked={pathwayId === p.id}
                onChange={() => setPathwayId(p.id)}
              />
              <span>{p.pathwayName} ({p.pathwayType})</span>
            </label>
          ))}
        </div>
      )}

      {current.code === 'ACADEMIC_CONTEXT' && (
        <p className="text-sm text-slate-600">
          Select your curriculum, level, and academic year or institution where applicable.
        </p>
      )}

      {current.code === 'ENROLMENT' && (
        <p className="text-sm text-slate-600">
          Active/pending enrolments found: <strong>{existingEnrolmentsCount}</strong>. You can register for additional courses anytime.
        </p>
      )}

      {current.code === 'LEARNING_PREFERENCES' && (
        <div className="grid gap-3 md:grid-cols-2">
          <select
            value={learningFormat}
            onChange={(e) => setLearningFormat(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="HYBRID">Hybrid</option>
            <option value="LIVE">Live Classes</option>
            <option value="VIDEO">Recorded Video</option>
            <option value="READING">Reading</option>
          </select>
          <select
            value={studyTime}
            onChange={(e) => setStudyTime(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="MORNING">Morning</option>
            <option value="AFTERNOON">Afternoon</option>
            <option value="EVENING">Evening</option>
            <option value="WEEKEND">Weekend</option>
          </select>
        </div>
      )}

      {current.code === 'REVIEW_COMPLETE' && (
        <div className="space-y-2 text-sm text-slate-700">
          <p>Name: {firstName} {lastName}</p>
          <p>Learning Format: {learningFormat} · Study Time: {studyTime}</p>
        </div>
      )}

      <div className="flex justify-between pt-2">
        <button
          type="button"
          disabled={stepIdx === 0}
          onClick={() => setStepIdx((i) => i - 1)}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm disabled:opacity-40"
        >
          Back
        </button>
        <button
          type="button"
          onClick={async () => {
            const isLast = stepIdx === STEPS.length - 1;
            await onSaveStep(
              current.code,
              'COMPLETED',
              { firstName, lastName, pathwayId, learningFormat, studyTime },
              isLast,
            );
            if (isLast) {
              setCompleted(true);
            } else {
              setStepIdx((i) => i + 1);
            }
          }}
          className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
        >
          {stepIdx === STEPS.length - 1 ? 'Complete Onboarding' : 'Save & Continue'}
        </button>
      </div>
    </div>
  );
};
