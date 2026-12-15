'use client';

import { useRef } from 'react';
import { useAssignableTutors } from '@/hooks/courseAdmin';
import { availabilityText, type AssignableTutor, type Named } from '@/lib/courseAdmin';
import { Button, EmptyState, ErrorState, LoadingState } from '../ui';

function Facts({ tutor }: { tutor: AssignableTutor }) {
  const rows = [
    ['Expertise', tutor.expertise.join(', ') || 'None recorded'],
    ['Teaching services', tutor.services.join(', ') || 'None approved'],
    ['Assigned courses', tutor.courses.map((c) => c.title).join(', ') || 'None yet'],
    ['Weekly availability', tutor.availability.length ? `${availabilityText(tutor.availability)} (${tutor.availability[0].timezone})` : 'Not set'],
  ];
  return (
    <dl className="mt-1 space-y-1 text-xs">
      {rows.map(([label, value]) => (
        <div key={label}><dt className="inline text-slate-500">{label}: </dt><dd className="inline break-words">{value}</dd></div>
      ))}
    </dl>
  );
}

/** Chooses the course's tutor from those the server says may be assigned. The server checks again on save. */
export function TutorPicker({ value, current, onChange, disabled }: {
  value: string; current?: Named; onChange: (id: string) => void; disabled?: boolean;
}) {
  const tutors = useAssignableTutors();
  const dialog = useRef<HTMLDialogElement>(null);
  const chosen = tutors.data?.find((t) => t.id === value);
  const name = chosen?.name ?? (value && current?.id === value ? current.name : null);
  const pick = (id: string) => {
    onChange(id);
    dialog.current?.close();
  };

  return (
    <div role="group" aria-label="Assigned tutor" className="min-w-0 rounded-lg border border-slate-200 p-3">
      <p className="text-sm font-semibold">Assigned tutor</p>
      <p className="break-words text-sm">{name ?? (value ? 'Assigned tutor' : 'No tutor assigned')}</p>
      {chosen && <Facts tutor={chosen} />}
      {value && tutors.data && !chosen && <p className="text-xs text-amber-800">This tutor can no longer be newly assigned.</p>}
      {!disabled && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => dialog.current?.showModal()}>{value ? 'Change tutor' : 'Assign a tutor'}</Button>
          {value && <Button type="button" variant="outline" onClick={() => onChange('')}>Remove tutor</Button>}
        </div>
      )}
      <dialog ref={dialog} aria-label="Assign a tutor" className="m-auto max-h-[85vh] w-[min(36rem,92vw)] overflow-y-auto rounded-2xl p-4 backdrop:bg-slate-900/40">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-base font-bold">Assign a tutor</h2>
          <Button type="button" variant="outline" onClick={() => dialog.current?.close()}>Close</Button>
        </div>
        <p className="mb-3 text-xs text-slate-500">Only approved tutors with an active account are listed.</p>
        {tutors.isError ? <ErrorState message={tutors.error.message} onRetry={() => void tutors.refetch()} />
          : !tutors.data ? <LoadingState label="Loading tutors" />
          : !tutors.data.length ? <EmptyState title="No tutor can be assigned yet">Approve a tutor’s verification first.</EmptyState>
          : (
            <ul className="space-y-2">
              {tutors.data.map((t) => (
                <li key={t.id} className="rounded-xl border border-slate-200 p-3">
                  <p className="break-words text-sm font-bold">{t.name}</p>
                  {t.headline && <p className="break-words text-xs text-slate-600">{t.headline}</p>}
                  <Facts tutor={t} />
                  <div className="mt-2">
                    <Button type="button" variant="accent" disabled={t.id === value} onClick={() => pick(t.id)}>
                      {t.id === value ? 'Assigned' : 'Assign'}<span className="sr-only"> {t.name}</span>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
      </dialog>
    </div>
  );
}
