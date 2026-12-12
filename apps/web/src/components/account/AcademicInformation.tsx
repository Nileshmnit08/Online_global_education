'use client';

import Link from 'next/link';
import { EmptyState } from '@/components/ui';
import { useAcademicContexts, useAccountProfile } from '@/hooks/account';
import { useLearningCourses } from '@/hooks/student';
import { Query } from '@/components/query';
import type { AcademicContext, AccountProfile } from '@/lib/account';

const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0">
    <dt className="text-xs text-slate-500">{label}</dt>
    <dd className="break-words text-sm font-semibold">{children}</dd>
  </div>
);
const none = <span className="font-normal text-slate-500">Not provided</span>;
const nameless = <span className="font-normal text-slate-500">On file; the platform does not give its name</span>;
const label = (s: string) => s.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());

function Details({ account, contexts }: { account: AccountProfile; contexts: AcademicContext[] }) {
  const active = contexts[0];
  return (
    <dl className="grid gap-4 sm:grid-cols-2">
      <Fact label="Student ID">{account.studentProfile?.studentCode ?? none}</Fact>
      <Fact label="Academic status">{account.studentProfile ? label(account.studentProfile.academicStatus) : none}</Fact>
      <Fact label="Education pathway">{active?.pathwayName ?? none}</Fact>
      <Fact label="Grade or level">{active?.educationLevelName ?? none}</Fact>
      <Fact label="Institution">{account.studentProfile?.institutionId || active?.institutionId ? nameless : none}</Fact>
      <Fact label="Academic year">{active?.academicYearId ? nameless : none}</Fact>
    </dl>
  );
}

/** Pathway, level, institution and year come from the student's active enrolments. Only what the platform holds is shown. */
export function AcademicInformation() {
  const account = useAccountProfile();
  const contexts = useAcademicContexts();
  const courses = useLearningCourses();
  return (
    <div className="space-y-5">
      <Query query={account}>
        {(a) => (
          <Query query={contexts}>
            {(c) => <Details account={a} contexts={c} />}
          </Query>
        )}
      </Query>
      <div>
        <h3 className="mb-2 text-sm font-bold">Enrolled courses</h3>
        <Query query={courses}>
          {(list) =>
            list.length ? (
              <ul className="flex flex-wrap gap-2">
                {list.map((c) => (
                  <li key={c.courseId}>
                    <Link href={`/student/courses/${c.courseId}`} className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-50">{c.courseName}</Link>
                  </li>
                ))}
              </ul>
            ) : <EmptyState title="Not enrolled in any course yet" />
          }
        </Query>
      </div>
    </div>
  );
}
