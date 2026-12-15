import type { Metadata } from 'next';
import { PublicTutorProfile } from '@/components/tutor-profile';

export const metadata: Metadata = { title: 'Tutor' };

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <PublicTutorProfile slug={(await params).slug} />;
}
