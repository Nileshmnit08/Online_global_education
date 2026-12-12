'use client';

import { AvailabilityNotice, LearningActivityTimeline, PerformanceInsights, StudentAnalyticsOverview, SubjectPerformanceChart } from '@/components/analytics/sections';
import { Card, CardLink } from '@/components/ui';

export default function AnalyticsOverviewPage() {
  return (
    <>
      <StudentAnalyticsOverview />
      <Card title="Performance insights"><PerformanceInsights /></Card>
      <Card title="Subject performance" action={<CardLink href="/student/analytics/academic-performance">Details</CardLink>}><SubjectPerformanceChart /></Card>
      <Card title="Learning activity"><LearningActivityTimeline /></Card>
      <AvailabilityNotice />
    </>
  );
}
