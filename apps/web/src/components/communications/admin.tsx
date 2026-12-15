'use client';

import { useApi } from '@/components/query';
import { Card } from '@/components/ui';
import { Announcements } from './announcements';
import { NotificationMonitoring } from './monitoring';

export function AdminCommunication() {
  const courses = useApi<{ items: { id: string; title: string }[] }>('/admin/courses?limit=100');
  return (
    <div className="space-y-4">
      <Announcements stats audiences={['ALL_USERS', 'ALL_STUDENTS', 'ALL_TUTORS', 'COURSE']} courses={courses.data?.items ?? []} />
      <NotificationMonitoring />
      <Card title="Not available yet">
        <p className="text-sm text-slate-600">The platform has no records for direct messages from administrators, message templates or chosen recipient lists, and it sends no email or push notifications.</p>
      </Card>
    </div>
  );
}