'use client';

import { AssignmentPerformanceChart, ExamPerformanceChart, SubjectPerformanceChart } from '@/components/analytics/sections';
import { Card } from '@/components/ui';

export default function AcademicPerformancePage() {
  return (
    <>
      <Card title="Subject performance"><SubjectPerformanceChart /></Card>
      <Card title="Assignment performance"><AssignmentPerformanceChart /></Card>
      <Card title="Examination performance"><ExamPerformanceChart /></Card>
    </>
  );
}
