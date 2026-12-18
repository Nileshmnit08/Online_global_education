'use client';

import { AcademicProgressReport } from '@/components/analytics/AcademicProgressReport';
import { ReportCard, reportCardPath } from '@/components/analytics/report-card';

export default function ReportsPage() {
  return (
    <div className="space-y-4">
      <ReportCard path={reportCardPath.student()} />
      <AcademicProgressReport />
    </div>
  );
}
