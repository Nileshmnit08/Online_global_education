import type { Metadata } from 'next';
import { Unavailable } from '@/components/ui';

export const metadata: Metadata = { title: 'Terms of Service' };

export default function Page() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-10">
      <h1 className="text-3xl font-bold">Terms of Service</h1>
      <Unavailable title="Not yet published">The approved text must be added before public registration opens.</Unavailable>
    </div>
  );
}
