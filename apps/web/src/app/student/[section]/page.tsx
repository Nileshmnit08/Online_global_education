'use client';

import { notFound, useParams } from 'next/navigation';
import type { ReactNode } from 'react';

export default function StudentSection() {
  const { section } = useParams<{ section: string }>();
  const sections: Record<string, () => ReactNode> = {};
  const render = sections[section];
  if (!render) notFound();
  return <div className="embedded space-y-4">{render()}</div>;
}
