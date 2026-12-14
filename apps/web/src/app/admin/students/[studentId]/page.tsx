import { AdminStudent } from '@/components/admin-academic/people';

export default async function Page({ params }: { params: Promise<{ studentId: string }> }) {
  return <AdminStudent studentId={(await params).studentId} />;
}
