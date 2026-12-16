import { AdminAssignmentDetail } from '@/components/admin-assignments/AdminAssignmentDetail';

export default async function AdminAssignmentSubmissionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <AdminAssignmentDetail assignmentId={id} initialTab="submissions" />;
}
