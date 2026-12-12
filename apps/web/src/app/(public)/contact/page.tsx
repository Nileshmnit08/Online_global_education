import type { Metadata } from 'next';
import { Unavailable } from '@/components/ui';

export const metadata: Metadata = { title: 'Contact' };

export default function Contact() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-10">
      <h1 className="text-3xl font-bold">Contact</h1>
      <Unavailable title="Contact details not published yet">An approved support address and contact form are still to be provided.</Unavailable>
    </div>
  );
}
