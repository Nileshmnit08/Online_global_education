'use client';

import { useState, type ReactNode } from 'react';
import { ASSIGNMENTS_PATH } from '@/components/parent/assignments';
import {
  AcademicProgressCard, AssignmentOverview, AttendanceCard, ChildSummary, ClassOverview, DASHBOARD_THEME, FeesCard, LearningInfoCard,
  MessagesCard, NotificationsCard, ParentHeader, UpcomingCard, useChildReportCard, useUnreadCount,
} from '@/components/parent/dashboard';
import styles from '@/components/parent/family-dashboard.module.css';
import { FamilyIllustration } from '@/components/parent/family-illustration';
import { Query, useApi } from '@/components/query';
import { Card, CardLink, cx, EmptyState } from '@/components/ui';
import type { ParentAssignments } from '@/lib/parentAssignments';
import {
  activeChildren, can, greetingName, type LinkedChild, linkState, PARENT_DASHBOARD_PATH, type ParentDashboardData, parentOfLine,
} from '@/lib/parentDashboard';
import { useSession } from '@/lib/session';

// EDU-PAR-002/003: the parent dashboard. Same sources as before (EDU-020/021 parent APIs, the parent assignments and
// classes endpoints, the parent report card and the user's own notifications); no new endpoint.
// EDU-PAR-003: on a wide screen the cards sit around a family illustration on a round platform, joined to it by lines.
export default function ParentDashboard() {
  const { name } = useSession();
  const [selected, setSelected] = useState('');
  // The API rejects a studentId that is not an active, verified child of this parent.
  const dashboard = useApi<ParentDashboardData>(`${PARENT_DASHBOARD_PATH}${selected ? `?studentId=${encodeURIComponent(selected)}` : ''}`, { keepPrevious: true });
  const unread = useUnreadCount();

  return (
    <div style={DASHBOARD_THEME} className="-m-3 space-y-5 bg-gradient-to-b from-blue-50 via-sky-50/50 to-white p-3 sm:-m-5 sm:p-5">
      <Query query={dashboard}>
        {(d) => {
          const active = activeChildren(d.children);
          const child = active.find((c) => c.studentId === d.selectedChildId) ?? null;
          const first = greetingName(d.parentProfile, name);
          const header = (className?: string) => (
            <ParentHeader
              className={className}
              greeting={first ? `Welcome, ${first}` : 'Welcome'}
              parentOf={parentOfLine(active.map((c) => c.studentName))}
              name={first ?? name}
              unread={unread.data?.unreadCount ?? null}
              picker={
                active.length > 1 && child ? (
                  <label className="mt-2 flex items-center gap-2 text-sm font-semibold text-slate-700">
                    Child
                    <select
                      value={child.studentId}
                      onChange={(e) => setSelected(e.target.value)}
                      className="min-h-11 min-w-0 rounded-lg border border-blue-200 bg-white px-3 text-sm focus-visible:outline-2 focus-visible:outline-blue-600"
                    >
                      {active.map((c) => <option key={c.studentId} value={c.studentId}>{c.studentName}</option>)}
                    </select>
                  </label>
                ) : null
              }
            />
          );
          if (!child) {
            return (
              <div className="mx-auto max-w-2xl space-y-5">
                {header()}
                <NoChild state={linkState(d.children)} />
              </div>
            );
          }
          return <ChildView key={child.studentId} child={child} data={d} header={header(styles.header)} />;
        }}
      </Query>
    </div>
  );
}

function NoChild({ state }: { state: ReturnType<typeof linkState> }) {
  const text = {
    none: { title: 'No child linked yet', link: 'Link a child' },
    pending: { title: 'Waiting for a link to be verified', link: 'Check link status' },
    ended: { title: 'Access to your linked child has ended', link: 'Review your links' },
    active: { title: 'Choose a child', link: 'My children' },
  }[state];
  return (
    <Card title="My children">
      <EmptyState title={text.title}>
        <CardLink href="/parent/children">{text.link}</CardLink>
      </EmptyState>
    </Card>
  );
}

/**
 * Where each connector meets its card, in percent of the composition (wide layout only). The lines run behind the cards
 * and end at these nodes; the centre is the family on the platform.
 */
const CENTRE = { x: 50, y: 60 };
/** The ring on the platform around the family, where the lines start. */
const RING = { rx: 19, ry: 17 };
const ANCHORS = [
  { id: 'header', x: 50, y: 30 },
  { id: 'progress', x: 31, y: 30 },
  { id: 'info', x: 69, y: 30 },
  { id: 'notes', x: 31, y: 55 },
  { id: 'attend', x: 69, y: 55 },
  { id: 'fees', x: 31, y: 84 },
  { id: 'messages', x: 69, y: 84 },
];

function Connectors() {
  return (
    <>
      <svg className={styles.connectors} data-testid="family-connectors" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden focusable="false">
        <ellipse cx={CENTRE.x} cy={CENTRE.y} rx={RING.rx} ry={RING.ry} fill="none" stroke="#bfdbfe" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {ANCHORS.map((a) => {
          // Each line leaves the ring around the family (not its middle) and bends gently on its way to the card.
          const t = Math.atan2(a.y - CENTRE.y, a.x - CENTRE.x);
          const sx = CENTRE.x + RING.rx * Math.cos(t);
          const sy = CENTRE.y + RING.ry * Math.sin(t);
          const cx = (a.x + sx) / 2 + (a.x < CENTRE.x ? 3 : a.x > CENTRE.x ? -3 : 0);
          const cy = (a.y + sy) / 2 + (a.y < CENTRE.y ? 4 : -4);
          return (
            <path
              key={a.id}
              d={`M ${sx.toFixed(2)} ${sy.toFixed(2)} Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${a.x} ${a.y}`}
              fill="none"
              stroke="#93c5fd"
              strokeWidth="2"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
              opacity="0.85"
            />
          );
        })}
      </svg>
      {ANCHORS.map((a) => <span key={a.id} className={styles.node} style={{ left: `${a.x}%`, top: `${a.y}%` }} aria-hidden />)}
    </>
  );
}

function Slot({ area, children }: { area: string; children: ReactNode }) {
  return <div className={cx('min-w-0', area)}>{children}</div>;
}

/** Everything about one child. Keyed by child, so switching starts each card fresh rather than showing the last child. */
function ChildView({ child, data, header }: { child: LinkedChild; data: ParentDashboardData; header: ReactNode }) {
  const report = useChildReportCard(child);
  const assignments = useApi<ParentAssignments>(ASSIGNMENTS_PATH, { refetchOnMount: 'always' });
  const overview = data.summary?.overview;
  // Fees only with an explicit VIEW_FEES grant: never inferred from academic access. Without it, the fees place in the
  // composition holds the upcoming activities instead.
  const fees = can(child, 'VIEW_FEES');
  const upcoming = <UpcomingCard section={data.summary?.upcomingActivities} />;
  return (
    <>
      <div className={styles.stage}>
        <div className={styles.radial} data-testid="family-composition">
          <div className={styles.disc} aria-hidden />
          <Connectors />
          {header}
          <div className={styles.family}>
            <FamilyIllustration className={styles.familyArt} />
          </div>
          <Slot area={styles.progress}><AcademicProgressCard child={child} report={report} /></Slot>
          <Slot area={styles.info}><LearningInfoCard child={child} overview={overview} /></Slot>
          <Slot area={styles.notes}><NotificationsCard /></Slot>
          <Slot area={styles.attend}><AttendanceCard child={child} report={report} /></Slot>
          <Slot area={styles.fees}>{fees ? <FeesCard /> : upcoming}</Slot>
          <Slot area={styles.messages}><MessagesCard /></Slot>
        </div>
      </div>
      <ChildSummary child={child} overview={overview} report={report} assignments={assignments} />
      <div className="grid gap-4 xl:grid-cols-3">
        {fees && <div className="min-w-0">{upcoming}</div>}
        <div className="min-w-0 xl:col-span-2">{assignments.data && <AssignmentOverview data={assignments.data} />}</div>
        <ClassOverview />
      </div>
    </>
  );
}
