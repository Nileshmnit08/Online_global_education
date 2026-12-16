import { AdminExaminationForm } from '@/components/admin-examinations/AdminExaminationForm';

export default async function AdminEditExaminationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AdminExaminationForm examId={id} />;
}
