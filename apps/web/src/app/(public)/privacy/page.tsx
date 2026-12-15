import type { Metadata } from 'next';
import { Unavailable } from '@/components/ui';
import { getT } from '@/i18n/server';

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())('meta.privacy') };
}

// When the approved policy is published it stays in English, the authoritative version, with
// language.englishOnly shown to visitors using another language: no unreviewed legal translation.
export default async function Page() {
  const t = await getT();
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-10">
      <h1 className="text-3xl font-bold">{t('meta.privacy')}</h1>
      {t.locale !== 'en' && <p lang={t.locale} className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{t('language.englishOnly')}</p>}
      <Unavailable title={t('legal.notPublished')}>{t('legal.notPublishedHint')}</Unavailable>
    </div>
  );
}