'use client';

import { ScheduleTabs } from '@/components/tutor/schedule/shared';
import { MyClasses } from './list';

export function TutorClasses({ initial }: { initial?: 'upcoming' | 'completed' }) {
  return <MyClasses audience="tutor" initial={initial} nav={<ScheduleTabs />} />;
}
