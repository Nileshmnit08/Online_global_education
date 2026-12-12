import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'About' };

export default function About() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-10">
      <h1 className="text-3xl font-bold">About</h1>
      <p>Global Online Education is a learning platform for students, tutors, parents and institutions.</p>
      <p className="text-sm text-slate-600">Placeholder: the organisation’s story, team and registration details have not been supplied yet.</p>
    </div>
  );
}
