import type { Tone } from '@/lib/student';
import { cx } from '../ui';

const TONE: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700',
  info: 'bg-blue-50 text-blue-800',
  good: 'bg-green-50 text-green-800',
  bad: 'bg-red-50 text-red-800',
};

export const Badge = ({ label, tone }: { label: string; tone: Tone }) => (
  <span className={cx('shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold', TONE[tone])}>{label}</span>
);
