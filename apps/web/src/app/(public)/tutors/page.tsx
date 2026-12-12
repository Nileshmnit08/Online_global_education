import type { Metadata } from 'next';
import { TutorGrid } from '@/components/catalogue';

export const metadata: Metadata = { title: 'Tutors' };

export default function Tutors() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="mb-6 text-3xl font-bold">Tutors</h1>
      <TutorGrid />
    </div>
  );
}
