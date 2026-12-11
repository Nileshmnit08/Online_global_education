import React, { useState } from 'react';

export interface SubjectEditorProps {
  onCreateSubject: (input: {
    code: string;
    name: string;
    subjectCategory: string;
  }) => Promise<void>;
}

export const SubjectManagementPanel: React.FC<SubjectEditorProps> = ({
  onCreateSubject,
}) => {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Mathematics');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onCreateSubject({ code, name, subjectCategory: category });
    setCode('');
    setName('');
  };

  return (
    <form onSubmit={handleSubmit} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-4">
      <h3 className="text-base font-bold text-slate-900 md:col-span-4">Create Reusable Subject</h3>
      <input required placeholder="CODE (e.g., MATH)" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      <input required placeholder="Subject Name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      <input required placeholder="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white">Save Subject</button>
    </form>
  );
};

export interface CourseUnitItem {
  id: string;
  unitType: 'CHAPTER' | 'MODULE' | 'TOPIC' | 'SUBTOPIC';
  unitName: string;
  sequenceOrder: number;
}

export interface CourseStructureEditorProps {
  courseTitle: string;
  status: string;
  units: CourseUnitItem[];
  onPublishCurriculum?: () => Promise<void>;
}

export const CourseStructureEditor: React.FC<CourseStructureEditorProps> = ({
  courseTitle,
  status,
  units,
  onPublishCurriculum,
}) => (
  <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
    <div className="flex items-center justify-between">
      <div>
        <h3 className="text-lg font-bold text-slate-900">{courseTitle}</h3>
        <span className="text-xs text-slate-500">Status: {status}</span>
      </div>
      {onPublishCurriculum && status === 'DRAFT' && (
        <button
          type="button"
          onClick={onPublishCurriculum}
          className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
        >
          Publish Structure
        </button>
      )}
    </div>
    <ul className="divide-y divide-slate-100 text-sm">
      {units.map((u) => (
        <li key={u.id} className="flex items-center justify-between py-2">
          <span>
            <strong className="mr-2 text-xs text-blue-700">[{u.unitType}]</strong>
            {u.unitName}
          </span>
          <span className="text-xs text-slate-400">#{u.sequenceOrder}</span>
        </li>
      ))}
    </ul>
  </div>
);
