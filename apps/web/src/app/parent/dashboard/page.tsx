'use client';

import { UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import {
  AnnouncementsSection, ExamResultsSection, MonthlyAttendanceSection, SubjectSummarySection, TestDataBanner, TutorFeedbackSection, useAcademicRecord,
  useMonthlyAttendance, useMonthState, useParentInbox,
} from '@/components/parent/academic-record';
import { ASSIGNMENTS_PATH } from '@/components/parent/assignments';
import {
  AssignmentOverview, ClassOverview, ChildSummary, DASHBOARD_THEME, ParentHeader, UpcomingCard, useChildReportCard, useUnreadCount,
} from '@/components/parent/dashboard';
import styles from '@/components/parent/family-dashboard.module.css';
import { FamilyIllustration } from '@/components/parent/family-illustration';
import { usePanels } from '@/components/parent/panel-card';
import {
  AttendancePanel, FeesPanel, InfoPanel, MessagesPanel, type NoChildLink, NotificationsPanel, ProgressPanel,
} from '@/components/parent/panels';
import { LazyWhenVisible } from '@/components/lazy';
import { Query, useApi } from '@/components/query';
import { cx } from '@/components/ui';
import type { ParentAssignments } from '@/lib/parentAssignments';
import {
  activeChildren, greetingName, type LinkedChild, linkState, type Overview, PARENT_DASHBOARD_PATH, type PanelId, type ParentDashboardData, parentOfLine,
  DASHBOARD_PAGE_SECTIONS,
} from '@/lib/parentDashboard';
import { useSession } from '@/lib/session';

/** A parent with no verified child: the child panels are shown with no child, so none of them can ask for one. */
const NO_CHILD: LinkedChild = { studentId: '', studentName: '', accessStatus: 'NONE', enrolmentCount: 0 };
// EDU-PAR-002/003: the parent dashboard. Sources: the EDU-020/021 parent APIs, the parent assignments and classes
// endpoints, the parent report card and the user's own notifications. EDU-PAR-004 adds the parent monthly attendance
// and academic record (published results, released feedback) endpoints.
// EDU-PAR-003: on a wide screen the cards sit around a family illustration on a round platform, joined to it by lines.
export default function ParentDashboard() {
  const { name } = useSession();
  const [selected, setSelected] = useState('');
  // The API rejects a studentId that is not an active, verified child of this parent.
  // EDU-PAR-PERF-001: only the sections this page reads (overview, upcoming); the rest have their own endpoints below.
  const dashboard = useApi<ParentDashboardData>(`${PARENT_DASHBOARD_PATH}?sections=${DASHBOARD_PAGE_SECTIONS}${selected ? `&studentId=${encodeURIComponent(selected)}` : ''}`, { keepPrevious: true });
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
                !child ? (
                  <LinkAction state={linkState(d.children)} />
                ) : active.length > 1 ? (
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
          // EDU-PAR-003 remediation: the family composition is the page, with or without a linked child. Without one, the
          // cards say what would appear there and the welcome card offers the way to link a child.
          if (!child) return <NoChildView state={linkState(d.children)} header={header(styles.header)} />;
          return <ChildView key={child.studentId} child={child} data={d} header={header(styles.header)} />;
        }}
      </Query>
    </div>
  );
}

/** Why no child's records show, and the one action that fixes it (the parent's children page, where links are made). */
const LINK_TEXT = {
  none: { title: 'No child linked yet', link: 'Link a child' },
  pending: { title: 'Waiting for a link to be verified', link: 'Check link status' },
  ended: { title: 'Access to your linked child has ended', link: 'Review your links' },
  active: { title: 'Choose a child', link: 'My children' },
};

function LinkAction({ state }: { state: ReturnType<typeof linkState> }) {
  const text = LINK_TEXT[state];
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
      <p className="text-sm font-semibold text-slate-800">{text.title}</p>
      <Link
        href="/parent/children"
        className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        <UserPlus className="size-4" aria-hidden />
        {text.link}
      </Link>
    </div>
  );
}

function NoChildView({ state, header }: { state: ReturnType<typeof linkState>; header: ReactNode }) {
  const link = { label: LINK_TEXT[state].link, status: LINK_TEXT[state].title };
  // No child: the three child panels explain why they are empty and offer the link action; none of them asks the API for a child.
  return <Panels child={null} overview={undefined} link={link} header={header} />;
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

/** The family on its platform, the welcome card above it and six cards around it, joined by lines on a wide screen. */
function Composition({ header, progress, info, notes, attend, fees, messages }: Record<'header' | 'progress' | 'info' | 'notes' | 'attend' | 'fees' | 'messages', ReactNode>) {
  return (
    <div className={styles.stage}>
      <div className={styles.radial} data-testid="family-composition">
        <div className={styles.disc} aria-hidden />
        <Connectors />
        {header}
        <div className={styles.family}>
          <FamilyIllustration className={styles.familyArt} />
        </div>
        <Slot area={styles.progress}>{progress}</Slot>
        <Slot area={styles.info}>{info}</Slot>
        <Slot area={styles.notes}>{notes}</Slot>
        <Slot area={styles.attend}>{attend}</Slot>
        <Slot area={styles.fees}>{fees}</Slot>
        <Slot area={styles.messages}>{messages}</Slot>
      </div>
    </div>
  );
}

/** The six panels in the family composition. Every panel starts minimized; opening one starts its request (never before). */
function Panels({ child, overview, link, header }: { child: LinkedChild | null; overview: Overview | undefined; link: NoChildLink; header: ReactNode }) {
  const { open, seen, toggle } = usePanels();
  const report = useChildReportCard(child ?? NO_CHILD, !!child && (seen.has('progress') || seen.has('attend')));
  const unread = useUnreadCount();
  const inbox = useParentInbox(seen.has('notes'));
  const props = (id: PanelId) => ({ expanded: open === id, onToggle: () => toggle(id) });
  return (
    <Composition
      header={header}
      progress={<ProgressPanel child={child} report={report} link={link} {...props('progress')} />}
      info={<InfoPanel child={child} overview={overview} link={link} {...props('info')} />}
      notes={<NotificationsPanel unread={unread.data?.unreadCount} unreadFailed={unread.isError} inbox={inbox} {...props('notes')} />}
      attend={<AttendancePanel child={child} report={report} link={link} {...props('attend')} />}
      fees={<FeesPanel child={child} {...props('fees')} />}
      messages={<MessagesPanel {...props('messages')} />}
    />
  );
}

/** Everything about one child. Keyed by child, so switching starts each card fresh rather than showing the last child. */
function ChildView({ child, data, header }: { child: LinkedChild; data: ParentDashboardData; header: ReactNode }) {
  return (
    <>
      <Panels child={child} overview={data.summary?.overview} link={{ label: 'My children', status: 'Choose a child' }} header={header} />
      {/* EDU-PAR-005: the detail sections under the composition read many endpoints; they mount (and fetch) only when scrolled near. */}
      <LazyWhenVisible>
        <ChildDetails child={child} data={data} />
      </LazyWhenVisible>
    </>
  );
}

function ChildDetails({ child, data }: { child: LinkedChild; data: ParentDashboardData }) {
  const report = useChildReportCard(child);
  const assignments = useApi<ParentAssignments>(ASSIGNMENTS_PATH, { refetchOnMount: 'always' });
  const overview = data.summary?.overview;
  // EDU-PAR-004: the month of attendance, results, feedback and announcements, under the family composition.
  const [month, setMonth] = useMonthState();
  const record = useAcademicRecord(child);
  const attendance = useMonthlyAttendance(child, month);
  const testData = !!record.data?.containsTestData || !!attendance.data?.containsTestData;
  return (
    <div className="space-y-5">
      <TestDataBanner show={testData} />
      <ChildSummary child={child} overview={overview} report={report} assignments={assignments} />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="min-w-0"><UpcomingCard section={data.summary?.upcomingActivities} /></div>
        <div className="min-w-0 xl:col-span-2">{assignments.data && <AssignmentOverview data={assignments.data} />}</div>
        <ClassOverview />
      </div>
      <SubjectSummarySection child={child} report={report} record={record.data} />
      <MonthlyAttendanceSection child={child} month={month} onMonth={setMonth} />
      <ExamResultsSection child={child} query={record} />
      <div className="grid gap-4 xl:grid-cols-2">
        <TutorFeedbackSection child={child} query={record} />
        <AnnouncementsSection />
      </div>
    </div>
  );
}