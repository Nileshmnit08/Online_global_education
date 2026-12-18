import { Suspense } from 'react';
import { ExploreCatalogue } from '@/components/discovery/catalogue';
import { LoadingState } from '@/components/ui';

export default function TutorLearnExplorePage() {
  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-violet-100 bg-gradient-to-r from-violet-50 via-indigo-50/70 to-sky-50 px-6 py-5">
        <h2 className="text-xl font-bold tracking-tight text-slate-900">Keep Learning, Keep Growing</h2>
        <p className="mt-1 max-w-2xl text-sm text-slate-600">
          Explore high-quality courses, enrol, learn at your own pace and track your personal progress — all with your tutor account.
        </p>
      </section>
      <Suspense fallback={<LoadingState label="Loading courses" />}>
        <ExploreCatalogue />
      </Suspense>
    </div>
  );
}
