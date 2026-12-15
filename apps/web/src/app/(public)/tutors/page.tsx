import type { Metadata } from 'next';
import { TutorGrid } from '@/components/catalogue';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('meta.tutors') };
}

export default async function Tutors() {
  const t = await getT();
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="mb-6 text-3xl font-bold">{t('tutors.title')}</h1>
      <TutorGrid />
    </div>
  );
}
