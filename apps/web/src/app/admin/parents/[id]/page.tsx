import { AdminParentProfile } from '@/components/admin-parents/AdminParentProfile';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <AdminParentProfile parentId={(await params).id} />;
}
