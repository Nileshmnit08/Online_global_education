import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PublicCatalogue } from '@/components/public-courses';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('meta.courses') };
}

export default async function Courses() {
  const t = await getT();
  return (
    <div className="mx-auto max-w-6xl space-y-4 px-4 py-10">
      <h1 className="text-3xl font-bold">{t('catalogue.title')}</h1>
      <noscript><p>{t('catalogue.noScript')}</p></noscript>
      <Suspense>
        <PublicCatalogue />
      </Suspense>
    </div>
  );
}
