'use client';

import {
  AlertTriangle,
  Award,
  BookOpen,
  CalendarCheck2,
  ClipboardCheck,
  Download,
  GraduationCap,
  Search,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApi } from '@/components/query';
import { Button, Card, EmptyState, ErrorState, LoadingState, StatCard, cx } from '@/components/ui';

export type AcademicReportSection = 'overview' | 'students' | 'courses' | 'tutors' | 'at-risk';

interface OverviewResponse {
  metrics: {
    totalStudents: number;
    activeStudents: number;
    averageAttendance: number | null;
    attendanceAvailability: { status: string; reason: string };
    assignmentCompletionRate: number;
    averageExaminationScore: number;
    courseCompletionRate: number;
    studentsAtRisk: number;
    activeCourses: number;
  };
  formulas: Record<string, string>;
}

interface StudentListResponse {
  items: Array<{
    studentId: string;
    studentCode: string | null;
    name: string;
    email: string | null;
    accountStatus: string;
    attendancePercentage: number | null;
    assignmentsSubmitted: number;
    examAverage: number | null;
    courseProgress: number;
    trend: string;
  }>;
  total: number;
  page: number;
  pageSize: number;
}

interface CourseListResponse {
  items: Array<{
    courseId: string;
    title: string;
    courseCode: string | null;
    status: string;
    enrollmentCount: number;
    activeStudents: number;
    courseCompletionRate: number;
    examAverage: number | null;
  }>;
  total: number;
  page: number;
  pageSize: number;
}

interface TutorListResponse {
  items: Array<{
    tutorId: string;
    name: string;
    email: string | null;
    assignedCourses: number;
    classesConducted: number;
    totalClasses: number;
    classCompletionRate: number;
    evaluationsCompleted: number;
    sampleDisclosure: string;
  }>;
  total: number;
  page: number;
  pageSize: number;
}

interface AtRiskResponse {
  items: Array<{
    studentId: string;
    studentCode: string | null;
    name: string;
    email: string | null;
    indicators: string[];
    examAverage: number | null;
    courseProgress: number;
  }>;
  total: number;
  page: number;
  pageSize: number;
}

const SECTION_LINKS: Array<{ id: AcademicReportSection; label: string; href: string }> = [
  { id: 'overview', label: 'Overview', href: '/admin/academic-reports' },
  { id: 'students', label: 'Student Performance', href: '/admin/academic-reports/students' },
  { id: 'courses', label: 'Course Performance', href: '/admin/academic-reports/courses' },
  { id: 'tutors', label: 'Tutor Performance', href: '/admin/academic-reports/tutors' },
  { id: 'at-risk', label: 'At-Risk Students', href: '/admin/academic-reports/at-risk-students' },
];

export function AdminAcademicReportsDashboard({
  section = 'overview',
}: {
  section?: AcademicReportSection;
}) {
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [studentStatus, setStudentStatus] = useState('');
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const pageSize = 20;

  const filterQs = useMemo(() => {
    const p = new URLSearchParams();
    p.set('page', String(page));
    p.set('pageSize', String(pageSize));
    if (search.trim()) p.set('q', search.trim());
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    if (studentStatus) p.set('studentStatus', studentStatus);
    return p.toString();
  }, [page, search, from, to, studentStatus]);

  const overview = useApi<OverviewResponse>(
    section === 'overview' ? `/api/v1/admin/academic-reports/overview?${filterQs}` : null,
  );
  const students = useApi<StudentListResponse>(
    section === 'students' ? `/api/v1/admin/academic-reports/students?${filterQs}` : null,
  );
  const courses = useApi<CourseListResponse>(
    section === 'courses' ? `/api/v1/admin/academic-reports/courses?${filterQs}` : null,
  );
  const tutors = useApi<TutorListResponse>(
    section === 'tutors' ? `/api/v1/admin/academic-reports/tutors?${filterQs}` : null,
  );
  const atRisk = useApi<AtRiskResponse>(
    section === 'at-risk' ? `/api/v1/admin/academic-reports/at-risk-students?${filterQs}` : null,
  );

  async function handleExport(type: string, format: 'csv' | 'pdf') {
    setExporting(true);
    setExportError(null);
    let objectUrl: string | null = null;
    try {
      const p = new URLSearchParams(filterQs);
      p.set('type', type);
      p.set('format', format);
      const res = await fetch(`/api/v1/admin/academic-reports/export?${p.toString()}`, {
        credentials: 'include',
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = `academic-${type}-report.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      setExporting(false);
    }
  }

  const exportType =
    section === 'courses'
      ? 'course'
      : section === 'tutors'
        ? 'tutor'
        : section === 'at-risk'
          ? 'risk'
          : 'student';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Academic Reports & Analytics</h1>
          <p className="text-sm text-slate-600">
            Database-backed performance analytics across students, courses, tutors, and academic risk indicators.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            busy={exporting}
            onClick={() => void handleExport(exportType, 'csv')}
          >
            <Download className="size-4" aria-hidden />
            Export CSV
          </Button>
          <Button
            variant="outline"
            busy={exporting}
            onClick={() => void handleExport(exportType, 'pdf')}
          >
            <Download className="size-4" aria-hidden />
            Export PDF
          </Button>
        </div>
      </div>

      {exportError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {exportError}
        </div>
      )}

      <nav className="flex flex-wrap gap-2 border-b border-slate-200 pb-2" aria-label="Academic report sections">
        {SECTION_LINKS.map((item) => (
          <Link
            key={item.id}
            href={item.href}
            className={cx(
              'rounded-lg px-3 py-1.5 text-sm font-semibold transition',
              section === item.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
            )}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <Card>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by name, email, or course..."
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={studentStatus}
            onChange={(e) => {
              setStudentStatus(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by student status"
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Account Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="PENDING">Pending</option>
          </select>
          <div className="flex gap-2">
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
              aria-label="From date"
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"
            />
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
              aria-label="To date"
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-xs"
            />
          </div>
        </div>
      </Card>

      {section === 'overview' && (
        overview.isLoading ? (
          <LoadingState label="Loading academic overview..." />
        ) : overview.error ? (
          <ErrorState message={overview.error.message} onRetry={() => void overview.refetch()} />
        ) : overview.data ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Total Students" value={overview.data.metrics.totalStudents} icon={Users} />
              <StatCard label="Active Students" value={overview.data.metrics.activeStudents} icon={GraduationCap} />
              <StatCard
                label="Average Attendance"
                value={
                  overview.data.metrics.averageAttendance !== null
                    ? `${overview.data.metrics.averageAttendance}%`
                    : 'Unavailable'
                }
                note={overview.data.metrics.attendanceAvailability.reason}
                icon={CalendarCheck2}
              />
              <StatCard
                label="Assignment Completion"
                value={`${overview.data.metrics.assignmentCompletionRate}%`}
                icon={ClipboardCheck}
              />
              <StatCard
                label="Avg Exam Score"
                value={`${overview.data.metrics.averageExaminationScore}%`}
                icon={Award}
              />
              <StatCard
                label="Course Completion"
                value={`${overview.data.metrics.courseCompletionRate}%`}
                icon={BookOpen}
              />
              <StatCard
                label="Students at Risk"
                value={overview.data.metrics.studentsAtRisk}
                href="/admin/academic-reports/at-risk-students"
                icon={AlertTriangle}
              />
              <StatCard label="Active Courses" value={overview.data.metrics.activeCourses} icon={BookOpen} />
            </div>

            <Card title="Metric Formulas & Data Sources">
              <dl className="space-y-2 text-xs text-slate-700">
                {Object.entries(overview.data.formulas).map(([k, v]) => (
                  <div key={k} className="flex flex-col gap-0.5 border-b border-slate-100 pb-2 sm:flex-row sm:gap-3">
                    <dt className="min-w-48 font-semibold text-slate-900">{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        ) : null
      )}

      {section === 'students' && (
        <Card title="Student Performance Directory">
          {students.isLoading ? (
            <LoadingState label="Loading student performance..." />
          ) : students.error ? (
            <ErrorState message={students.error.message} onRetry={() => void students.refetch()} />
          ) : !students.data || students.data.items.length === 0 ? (
            <EmptyState title="No student performance records found" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                    <th className="py-2 pr-4">Student</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Assignments</th>
                    <th className="py-2 pr-4">Exam Avg</th>
                    <th className="py-2 pr-4">Course Progress</th>
                    <th className="py-2 pr-4">Trend</th>
                    <th className="py-2 text-right">Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {students.data.items.map((s) => (
                    <tr key={s.studentId}>
                      <td className="py-2.5 pr-4">
                        <div className="font-semibold text-slate-900">{s.name}</div>
                        <div className="text-xs text-slate-500">{s.email ?? s.studentCode ?? s.studentId}</div>
                      </td>
                      <td className="py-2.5 pr-4 text-xs">{s.accountStatus}</td>
                      <td className="py-2.5 pr-4 text-xs">{s.assignmentsSubmitted} submitted</td>
                      <td className="py-2.5 pr-4 text-xs font-semibold">
                        {s.examAverage !== null ? `${s.examAverage}%` : 'No published exams'}
                      </td>
                      <td className="py-2.5 pr-4 text-xs">{s.courseProgress}%</td>
                      <td className="py-2.5 pr-4 text-xs">{s.trend}</td>
                      <td className="py-2.5 text-right">
                        <Link
                          href={`/admin/academic-reports/students/${s.studentId}`}
                          className="text-xs font-semibold text-blue-700 hover:underline"
                        >
                          View Details
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {section === 'courses' && (
        <Card title="Course Performance">
          {courses.isLoading ? (
            <LoadingState label="Loading course performance..." />
          ) : courses.error ? (
            <ErrorState message={courses.error.message} onRetry={() => void courses.refetch()} />
          ) : !courses.data || courses.data.items.length === 0 ? (
            <EmptyState title="No courses found" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                    <th className="py-2 pr-4">Course</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Enrollments</th>
                    <th className="py-2 pr-4">Active</th>
                    <th className="py-2 pr-4">Completion</th>
                    <th className="py-2">Exam Avg</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {courses.data.items.map((c) => (
                    <tr key={c.courseId}>
                      <td className="py-2.5 pr-4 font-semibold">{c.title}</td>
                      <td className="py-2.5 pr-4 text-xs">{c.status}</td>
                      <td className="py-2.5 pr-4 text-xs">{c.enrollmentCount}</td>
                      <td className="py-2.5 pr-4 text-xs">{c.activeStudents}</td>
                      <td className="py-2.5 pr-4 text-xs">{c.courseCompletionRate}%</td>
                      <td className="py-2.5 text-xs">{c.examAverage !== null ? `${c.examAverage}%` : '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {section === 'tutors' && (
        <Card title="Tutor Performance">
          {tutors.isLoading ? (
            <LoadingState label="Loading tutor performance..." />
          ) : tutors.error ? (
            <ErrorState message={tutors.error.message} onRetry={() => void tutors.refetch()} />
          ) : !tutors.data || tutors.data.items.length === 0 ? (
            <EmptyState title="No tutor records found" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                    <th className="py-2 pr-4">Tutor</th>
                    <th className="py-2 pr-4">Assigned Courses</th>
                    <th className="py-2 pr-4">Classes Conducted</th>
                    <th className="py-2 pr-4">Completion Rate</th>
                    <th className="py-2 pr-4">Evaluations</th>
                    <th className="py-2">Sample Disclosure</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tutors.data.items.map((t) => (
                    <tr key={t.tutorId}>
                      <td className="py-2.5 pr-4 font-semibold">{t.name}</td>
                      <td className="py-2.5 pr-4 text-xs">{t.assignedCourses}</td>
                      <td className="py-2.5 pr-4 text-xs">
                        {t.classesConducted} / {t.totalClasses}
                      </td>
                      <td className="py-2.5 pr-4 text-xs">{t.classCompletionRate}%</td>
                      <td className="py-2.5 pr-4 text-xs">{t.evaluationsCompleted}</td>
                      <td className="py-2.5 text-xs text-slate-600">{t.sampleDisclosure}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {section === 'at-risk' && (
        <Card title="At-Risk Students (Deterministic Rule Indicators)">
          {atRisk.isLoading ? (
            <LoadingState label="Evaluating academic risk indicators..." />
          ) : atRisk.error ? (
            <ErrorState message={atRisk.error.message} onRetry={() => void atRisk.refetch()} />
          ) : !atRisk.data || atRisk.data.items.length === 0 ? (
            <EmptyState title="No students currently flagged by risk rules" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase text-slate-500">
                    <th className="py-2 pr-4">Student</th>
                    <th className="py-2 pr-4">Exam Avg</th>
                    <th className="py-2 pr-4">Course Progress</th>
                    <th className="py-2 pr-4">Triggered Indicators</th>
                    <th className="py-2 text-right">Drill-Down</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {atRisk.data.items.map((r) => (
                    <tr key={r.studentId}>
                      <td className="py-2.5 pr-4 font-semibold">{r.name}</td>
                      <td className="py-2.5 pr-4 text-xs">{r.examAverage !== null ? `${r.examAverage}%` : '-'}</td>
                      <td className="py-2.5 pr-4 text-xs">{r.courseProgress}%</td>
                      <td className="py-2.5 pr-4 text-xs text-rose-700">{r.indicators.join(' · ')}</td>
                      <td className="py-2.5 text-right">
                        <Link
                          href={`/admin/academic-reports/students/${r.studentId}`}
                          className="text-xs font-semibold text-blue-700 hover:underline"
                        >
                          Inspect
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
