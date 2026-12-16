import { AdminSubmissionDetail } from '@/components/admin-assignments/AdminSubmissionDetail';

export default async function AdminSubmissionDetailPage({
  params,
}: {
  params: Promise<{ id: string; submissionId: string }>;
}) {
  const { id, submissionId } = await params;
  return <AdminSubmissionDetail assignmentId={id} submissionId={submissionId} />;
}
