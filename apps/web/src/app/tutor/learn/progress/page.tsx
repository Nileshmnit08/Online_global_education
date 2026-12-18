'use client';

import AnalyticsOverviewPage from '@/app/student/analytics/page';
import CertificatesPage from '@/app/student/certificates/page';

export default function TutorLearnProgressPage() {
  return (
    <div className="space-y-6">
      <AnalyticsOverviewPage />
      <CertificatesPage />
    </div>
  );
}
