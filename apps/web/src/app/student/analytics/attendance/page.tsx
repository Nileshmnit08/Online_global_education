'use client';

import { AttendanceAnalytics } from '@/components/analytics/sections';
import { Card } from '@/components/ui';

export default function AttendancePage() {
  return <Card title="Attendance"><AttendanceAnalytics /></Card>;
}
