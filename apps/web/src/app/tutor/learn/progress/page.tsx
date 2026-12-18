'use client';

import CertificatesPage from '@/app/student/certificates/page';
import { AnalyticsFilters } from '@/components/analytics/AnalyticsFilters';
import { AnalyticsProvider } from '@/components/analytics/data';
import {
  AvailabilityNotice,
  LearningActivityTimeline,
  PerformanceInsights,
  StudentAnalyticsOverview,
  SubjectPerformanceChart,
} from '@/components/analytics/sections';
import { Card } from '@/components/ui';

export default function TutorLearnProgressPage() {
  return (
    <div className="space-y-6">
      <AnalyticsProvider>
        <div className="space-y-4">
          <div className="print:hidden">
            <AnalyticsFilters />
          </div>
          <StudentAnalyticsOverview />
          <Card title="Performance insights">
            <PerformanceInsights />
          </Card>
          <Card title="Subject performance">
            <SubjectPerformanceChart />
          </Card>
          <Card title="Learning activity">
            <LearningActivityTimeline />
          </Card>
          <AvailabilityNotice />
        </div>
      </AnalyticsProvider>
      <CertificatesPage />
    </div>
  );
}
