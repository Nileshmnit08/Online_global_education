import React, { useState } from 'react';

export interface PathwayOption {
  id: string;
  pathwayName: string;
  pathwayType: 'SCHOOL' | 'PROFESSIONAL' | 'SKILL';
}

export interface StudentEnrolmentWizardProps {
  pathways: PathwayOption[];
  levels: Array<{ id: string; name: string; pathwayId: string }>;
  subjects: Array<{ id: string; name: string; isMandatory: boolean }>;
  courses: Array<{ id: string; title: string; difficultyLevel: string }>;
  onSubmitEnrolment: (payload: {
    pathwayId: string;
    educationLevelId: string;
    subjectIds: string[];
    courseIds: string[];
  }) => Promise<void>;
}

export const StudentEnrolmentWizard: React.FC<StudentEnrolmentWizardProps> = ({
  pathways,
  levels,
  subjects,
  courses,
  onSubmitEnrolment,
}) => {
  const [step, setStep] = useState(1);
  const [pathwayId, setPathwayId] = useState(pathways[0]?.id ?? '');
  const [levelId, setLevelId] = useState('');
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([]);
  const [selectedCourses, setSelectedCourses] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);

  const selectedPathway = pathways.find((p) => p.id === pathwayId);
  const filteredLevels = levels.filter((l) => l.pathwayId === pathwayId);

  const toggle = (list: string[], id: string, setter: (v: string[]) => void) => {
    setter(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  if (submitted) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-emerald-200 bg-emerald-50 p-6 text-center">
        <h2 className="text-xl font-bold text-emerald-800">Enrolment Request Submitted</h2>
        <p className="mt-2 text-sm text-emerald-700">
          Your academic enrolment is recorded and will be activated according to policy.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 rounded-xl border border-slate-200 bg-white p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900">Academic Enrolment Wizard</h1>
        <span className="text-xs font-semibold text-blue-700">Step {step} of 6</span>
      </div>

      {step === 1 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-700">1. Select Education Pathway</h2>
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

      {step === 2 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-700">
            2. Academic Context ({selectedPathway?.pathwayType})
          </h2>
          <p className="text-xs text-slate-500">
            {selectedPathway?.pathwayType === 'SCHOOL'
              ? 'Select country, curriculum, and academic year.'
              : 'Professional pathway selected — school grade/board fields are omitted.'}
          </p>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-slate-700">3. Select Academic Level</h2>
          <select
            value={levelId}
            onChange={(e) => setLevelId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Choose level...</option>
            {filteredLevels.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-700">4. Select Subjects</h2>
          {subjects.map((s) => (
            <label key={s.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={selectedSubjects.includes(s.id)}
                onChange={() => toggle(selectedSubjects, s.id, setSelectedSubjects)}
              />
              <span>{s.name} {s.isMandatory ? '(Mandatory)' : '(Elective)'}</span>
            </label>
          ))}
        </div>
      )}

      {step === 5 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-700">5. Select Courses</h2>
          {courses.map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={selectedCourses.includes(c.id)}
                onChange={() => toggle(selectedCourses, c.id, setSelectedCourses)}
              />
              <span>{c.title} [{c.difficultyLevel}]</span>
            </label>
          ))}
        </div>
      )}

      {step === 6 && (
        <div className="space-y-2 text-sm">
          <h2 className="font-semibold text-slate-700">6. Confirm Enrolment</h2>
          <p>Pathway: {selectedPathway?.pathwayName}</p>
          <p>Subjects selected: {selectedSubjects.length}</p>
          <p>Courses selected: {selectedCourses.length}</p>
        </div>
      )}

      <div className="flex justify-between pt-4">
        <button
          type="button"
          disabled={step === 1}
          onClick={() => setStep((s) => s - 1)}
          className="rounded-lg border border-slate-300 px-4 py-2 text-sm disabled:opacity-40"
        >
          Back
        </button>
        {step < 6 ? (
          <button
            type="button"
            onClick={() => setStep((s) => s + 1)}
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
          >
            Continue
          </button>
        ) : (
          <button
            type="button"
            onClick={async () => {
              await onSubmitEnrolment({
                pathwayId,
                educationLevelId: levelId,
                subjectIds: selectedSubjects,
                courseIds: selectedCourses,
              });
              setSubmitted(true);
            }}
            className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white"
          >
            Submit Enrolment
          </button>
        )}
      </div>
    </div>
  );
};
