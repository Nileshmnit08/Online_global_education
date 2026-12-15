import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Recovery } from '@/components/recovery';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('meta.choosePassword') };
}

export default function Page() {
  return (
    <Suspense>
      <Recovery />
    </Suspense>
  );
}