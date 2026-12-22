'use client';

import { WifiOff } from 'lucide-react';
import { cx } from '@/components/ui';
import { useNetworkRecovery } from '@/hooks/useNetworkRecovery';
import { Msg } from '@/i18n/msg';
import {
  AcademicProgressCard, AssignmentsExamsCard, AttendanceSummaryCard, EnrolledCoursesCard, RecentActivityCard, UpcomingClassesCard,
} from './cards';
import { StudentDashboardHeader } from './StudentDashboardHeader';
import { StudentIllustration } from './StudentIllustration';
import styles from './student-dashboard.module.css';

/** Where each connector meets its card, in percent of the composition (wide layout only). */
const CENTRE = { x: 50, y: 62 };
const RING = { rx: 17, ry: 15 };
const ANCHORS = [
  { x: 50, y: 22 },
  { x: 31, y: 14 },
  { x: 69, y: 14 },
  { x: 31, y: 48 },
  { x: 69, y: 48 },
  { x: 31, y: 82 },
  { x: 69, y: 82 },
];

/** Soft arcs and lines from the student to each card, behind the cards. Decorative only. */
function Connectors() {
  return (
    <>
      <svg className={styles.connectors} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden focusable="false" data-testid="student-connectors">
        <ellipse cx={CENTRE.x} cy={CENTRE.y} rx={RING.rx + 14} ry={RING.ry + 14} fill="none" stroke="#dbeafe" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <ellipse cx={CENTRE.x} cy={CENTRE.y} rx={RING.rx} ry={RING.ry} fill="none" stroke="#bfdbfe" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {ANCHORS.map((a, i) => {
          const t = Math.atan2(a.y - CENTRE.y, a.x - CENTRE.x);
          const sx = CENTRE.x + RING.rx * Math.cos(t);
          const sy = CENTRE.y + RING.ry * Math.sin(t);
          const cx = (a.x + sx) / 2 + (a.x < CENTRE.x ? 3 : a.x > CENTRE.x ? -3 : 0);
          const cy = (a.y + sy) / 2;
          return <path key={i} d={`M ${sx.toFixed(2)} ${sy.toFixed(2)} Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${a.x} ${a.y}`} fill="none" stroke="#93c5fd" strokeWidth="2" strokeLinecap="round" vectorEffect="non-scaling-stroke" opacity="0.85" />;
        })}
      </svg>
      {ANCHORS.map((a, i) => <span key={i} className={styles.node} style={{ left: `${a.x}%`, top: `${a.y}%` }} aria-hidden />)}
    </>
  );
}

const Slot = ({ area, children }: { area: string; children: React.ReactNode }) => <div className={cx('min-w-0', area)}>{children}</div>;

/** The welcome card above the student's picture, and six cards around them: on a wide screen as in the reference, otherwise stacked. */
export function StudentComposition() {
  const isOnline = useNetworkRecovery();
  return (
    <div className={styles.stage}>
      {!isOnline && (
        <div
          role="status"
          className="mb-3 flex items-center gap-2 rounded-2xl border border-blue-200 bg-blue-50/90 px-4 py-2.5 text-xs font-medium text-slate-700 shadow-sm"
        >
          <WifiOff className="size-4 shrink-0 text-blue-600" aria-hidden />
          <span><Msg k="errors.offline" /></span>
        </div>
      )}
      <div className={styles.radial} data-testid="student-composition">
        <div className={styles.disc} aria-hidden />
        <Connectors />
        <StudentDashboardHeader className={styles.header} />
        <div className={styles.family}><StudentIllustration className={styles.art} /></div>
        <Slot area={styles.progress}><AcademicProgressCard /></Slot>
        <Slot area={styles.info}><EnrolledCoursesCard /></Slot>
        <Slot area={styles.classes}><UpcomingClassesCard /></Slot>
        <Slot area={styles.work}><AssignmentsExamsCard /></Slot>
        <Slot area={styles.activity}><RecentActivityCard /></Slot>
        <Slot area={styles.attend}><AttendanceSummaryCard /></Slot>
      </div>
    </div>
  );
}
