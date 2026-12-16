import { AdminRolePermissionDetail } from '@/components/admin-settings/AdminRolePermissionDetail';

export default async function AdminSettingsRoleDetailPage({
  params,
}: {
  params: Promise<{ roleId: string }>;
}) {
  const { roleId } = await params;
  return <AdminRolePermissionDetail roleId={roleId} />;
}
