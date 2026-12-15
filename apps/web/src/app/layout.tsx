import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { I18nProvider } from '@/i18n/client';
import { directionOf } from '@/i18n/config';
import { loadMessages } from '@/i18n/messages';
import { getLocale, getT } from '@/i18n/server';
import './globals.css';
import { Providers } from './providers';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: { default: t('common.brand'), template: `%s · ${t('common.brand')}` },
    description: t('meta.defaultDescription'),
  };
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The language is decided on the server, so the first paint is already in it: no flash, no mismatch.
  const locale = await getLocale();
  const messages = await loadMessages(locale);
  return (
    <html lang={locale} dir={directionOf(locale)}>
      <body className="font-sans antialiased">
        <I18nProvider locale={locale} messages={messages}>
          <Providers>{children}</Providers>
        </I18nProvider>
      </body>
    </html>
  );
}
