import { AdminStudentAcademicReportDetail } from '@/components/admin-academic-reports/AdminStudentAcademicReportDetail';

export default async function AdminAcademicReportStudentDetailPage({
  params,
}: {
  params: Promise<{ studentId: string }>;
}) {
  const { studentId } = await params;
  return <AdminStudentAcademicReportDetail studentId={studentId} />;
}
