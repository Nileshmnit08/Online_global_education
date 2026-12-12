'use client';

import { CourseProgressChart, LearningActivityTimeline } from '@/components/analytics/sections';
import { Card } from '@/components/ui';

export default function CourseProgressPage() {
  return (
    <>
      <Card title="Course progress"><CourseProgressChart /></Card>
      <Card title="Learning activity"><LearningActivityTimeline /></Card>
    </>
  );
}
