'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useApi } from '@/components/query';
import { Card, EmptyState, ErrorState, LoadingState, cx } from '@/components/ui';

type StudentReportTab = 'overview' | 'attendance' | 'assignments' | 'examinations' | 'progress' | 'trends';

interface StudentReportDetailData {
  student: {
    id: string;
    studentCode: string | null;
    name: string;
    email: string | null;
    accountStatus: string;
  };
  attendance: { status: string; percentage: number | null; reason: string };
  courseProgress: Array<{
    courseId: string;
    courseTitle: string;
    courseStatus: string;
    progressPercentage: number;
    completedLessons: number;
    totalRequiredLessons: number;
  }>;
  assignments: Array<{
    submissionId: string;
    assignmentId: string;
    title: string;
    submissionStatus: string;
    submittedAt: string | null;
    isLate: boolean;
  }>;
  examinations: Array<{
    resultId: string;
    examTitle: string;
    marksObtained: number;
    totalMarks: number;
    percentage: number;
    passStatus: string;
    publishedAt: string | null;
  }>;
  trends: Array<{
    snapshotDate: string;
    courseCompletionPercentage: number | null;
    assignmentSubmissionRate: number | null;
    examinationAverage: number | null;
  }>;
}

const TABS: Array<{ id: StudentReportTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'assignments', label: 'Assignments' },
  { id: 'examinations', label: 'Examinations' },
  { id: 'progress', label: 'Course Progress' },
  { id: 'trends', label: 'Performance Trends' },
];

export function AdminStudentAcademicReportDetail({ studentId }: { studentId: string }) {
  const [tab, setTab] = useState<StudentReportTab>('overview');
  const detail = useApi<StudentReportDetailData>(`/api/v1/admin/academic-reports/students/${studentId}`);

  if (detail.isLoading) return <LoadingState label="Loading student academic report..." />;
  if (detail.error) return <ErrorState message={detail.error.message} onRetry={() => void detail.refetch()} />;
  if (!detail.data) return <EmptyState title="Student report not found" />;

  const d = detail.data;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/admin/academic-reports/students"
          className="mb-2 inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
        >
          <ArrowLeft className="size-3.5" aria-hidden />
          Back to Student Performance
        </Link>
        <h1 className="text-2xl font-bold text-slate-900">{d.student.name}</h1>
        <p className="text-sm text-slate-600">
          {d.student.email ?? d.student.studentCode ?? d.student.id} · Status: {d.student.accountStatus}
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cx(
              'rounded-lg px-3 py-1.5 text-sm font-semibold transition',
              tab === t.id ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Card title="Courses Tracked">
            <div className="text-2xl font-bold">{d.courseProgress.length}</div>
          </Card>
          <Card title="Assignments Submitted">
            <div className="text-2xl font-bold">{d.assignments.length}</div>
          </Card>
          <Card title="Published Exam Results">
            <div className="text-2xl font-bold">{d.examinations.length}</div>
          </Card>
        </div>
      )}

      {tab === 'attendance' && (
        <Card title="Attendance">
          <EmptyState title="Attendance Unavailable">{d.attendance.reason}</EmptyState>
        </Card>
      )}

      {tab === 'assignments' && (
        <Card title="Assignment Submissions">
          {d.assignments.length === 0 ? (
            <EmptyState title="No assignment submissions" />
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {d.assignments.map((a) => (
                <li key={a.submissionId} className="flex items-center justify-between py-2">
                  <span className="font-semibold">{a.title}</span>
                  <span className="text-xs text-slate-600">
                    {a.submissionStatus} {a.isLate ? '(Late)' : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === 'examinations' && (
        <Card title="Published Examination Results">
          {d.examinations.length === 0 ? (
            <EmptyState title="No published examination results" />
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {d.examinations.map((e) => (
                <li key={e.resultId} className="flex items-center justify-between py-2">
                  <span className="font-semibold">{e.examTitle}</span>
                  <span className="text-xs font-semibold">
                    {e.marksObtained} / {e.totalMarks} ({e.percentage}% · {e.passStatus})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === 'progress' && (
        <Card title="Course Progress">
          {d.courseProgress.length === 0 ? (
            <EmptyState title="No course progress records" />
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {d.courseProgress.map((p) => (
                <li key={p.courseId} className="flex items-center justify-between py-2">
                  <span className="font-semibold">{p.courseTitle}</span>
                  <span className="text-xs">
                    {p.progressPercentage}% ({p.completedLessons}/{p.totalRequiredLessons} lessons · {p.courseStatus})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === 'trends' && (
        <Card title="Performance Trends">
          {d.trends.length === 0 ? (
            <EmptyState title="No historical analytics snapshots available" />
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {d.trends.map((t) => (
                <li key={t.snapshotDate} className="flex items-center justify-between py-2">
                  <span className="font-semibold">{new Date(t.snapshotDate).toLocaleDateString()}</span>
                  <span>
                    Course: {t.courseCompletionPercentage ?? '-'}% · Exam: {t.examinationAverage ?? '-'}%
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
