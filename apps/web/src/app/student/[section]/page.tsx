'use client';

import { notFound, useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { ComingSoon } from '@/components/ui';

export default function StudentSection() {
  const { section } = useParams<{ section: string }>();
  const sections: Record<string, () => ReactNode> = {
    'live-classes': () => <ComingSoon title="Live classes are not available yet" />,
  };
  const render = sections[section];
  if (!render) notFound();
  return <div className="embedded space-y-4">{render()}</div>;
}
