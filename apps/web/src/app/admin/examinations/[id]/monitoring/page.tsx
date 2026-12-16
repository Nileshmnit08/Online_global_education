import { AdminExaminationDetail } from '@/components/admin-examinations/AdminExaminationDetail';

export default async function AdminExaminationMonitoringPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AdminExaminationDetail examId={id} initialTab="monitoring" />;
}
