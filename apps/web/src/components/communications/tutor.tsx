'use client';

import { useState } from 'react';
import { useApi } from '@/components/query';
import { cx } from '@/components/ui';
import { TUTOR_COURSES } from '@/hooks/tutor';
import { Announcements } from './announcements';
import { Inbox } from './inbox';

const SECTIONS = ['Inbox', 'Announcements', 'Course Messages', 'Student Queries'] as const;

export function TutorCommunications() {
  const [section, setSection] = useState<(typeof SECTIONS)[number]>('Inbox');
  const courses = useApi<{ courseId: string; title: string }[]>(TUTOR_COURSES);
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Communication sections" className="flex flex-wrap gap-2">
        {SECTIONS.map((s) => (
          <button key={s} type="button" aria-pressed={section === s} onClick={() => setSection(s)}
            className={cx('min-h-11 rounded-full border px-4 text-sm font-semibold', section === s ? 'border-(--accent) bg-(--accent) text-white' : 'border-slate-300 bg-white hover:bg-slate-50')}>
            {s}
          </button>
        ))}
      </div>
      {section === 'Announcements'
        ? <Announcements audiences={['COURSE']} courses={(courses.data ?? []).map((c) => ({ id: c.courseId, title: c.title }))} />
        : <Inbox key={section} portal="tutor" view={section === 'Course Messages' ? 'course' : section === 'Student Queries' ? 'queries' : 'all'} />}
    </div>
  );
}