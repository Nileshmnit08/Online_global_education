'use client';

import { useParams } from 'next/navigation';
import { AdminEditClassForm } from '@/components/classes/admin-form';

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <AdminEditClassForm id={id} />;
}
