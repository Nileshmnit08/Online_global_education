import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PublicCatalogue } from '@/components/public-courses';

export const metadata: Metadata = { title: 'Courses' };

export default function Courses() {
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-10">
      <h1 className="text-3xl font-bold">Courses</h1>
      <noscript><p>JavaScript is needed to browse the courses.</p></noscript>
      <Suspense>
        <PublicCatalogue />
      </Suspense>
    </div>
  );
}