import { BookOpen, Compass, LineChart, UserCircle } from 'lucide-react';
import Link from 'next/link';
import { Card } from '../ui';

const LINKS = [
  ['/student/courses', 'My Courses', BookOpen],
  ['/student/explore', 'Course Catalogue', Compass],
  ['/student/profile', 'My Profile', UserCircle],
  ['/student/analytics', 'Progress & Analytics', LineChart],
] as const;

export function QuickLinks() {
  return (
    <Card title="Quick Links">
      <nav aria-label="Quick links" className="grid grid-cols-2 gap-2">
        {LINKS.map(([href, label, Icon]) => (
          <Link key={href} href={href} className="flex min-h-20 flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 p-2 text-center text-xs font-semibold hover:bg-slate-50">
            <Icon className="size-5 text-(--accent)" aria-hidden />
            {label}
          </Link>
        ))}
      </nav>
    </Card>
  );
}
