import { Radio } from 'lucide-react';
import Link from 'next/link';
import { buttonClass, Card } from '@/components/ui';

type Audience = 'student' | 'tutor' | 'admin';

// The virtual classroom is not built. Scheduled classes are, and are offered where the portal has them.
const COPY: Record<Audience, { about: string; today: string; link: [string, string] }> = {
  student: {
    about: 'You will be able to join your tutor in an online classroom inside the platform.',
    today: 'Scheduled classes are separate and are managed under My Classes.',
    link: ['/student/classes', 'Go to My Classes'],
  },
  tutor: {
    about: 'Live teaching and a virtual classroom will be introduced in a future release.',
    today: 'Scheduling classes is separate and is managed under Class Schedule.',
    link: ['/tutor/classes', 'Go to Class Schedule'],
  },
  admin: {
    about: 'Planned feature: live teaching in a virtual classroom. There are no live sessions, figures or settings to manage.',
    today: 'Scheduled classes are separate and are managed under Classes.',
    link: ['/admin/classes', 'Go to Classes'],
  },
};

export function LiveClassesSoon({ audience }: { audience: Audience }) {
  const { about, today, link } = COPY[audience];
  return (
    <Card>
      <div className="mx-auto flex max-w-xl flex-col items-center gap-3 px-2 py-8 text-center sm:py-12">
        <span className="rounded-full bg-(--accent-soft) p-5 text-(--accent)">
          <Radio className="size-10" aria-hidden />
        </span>
        <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-bold uppercase tracking-wide text-amber-900">Coming soon</span>
        <h2 className="text-xl font-bold sm:text-2xl">Live Classes Are Coming Soon</h2>
        <p className="text-slate-700">This feature is planned for a future release. We’re working to bring interactive online classes to the platform.</p>
        <p className="text-sm text-slate-600">{about}</p>
        <p className="text-sm text-slate-600">{today}</p>
        <Link href={link[0]} className={buttonClass('outline')}>{link[1]}</Link>
      </div>
    </Card>
  );
}
