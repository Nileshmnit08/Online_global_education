import { AdminTutor } from '@/components/admin-academic/people';

export default async function Page({ params }: { params: Promise<{ tutorId: string }> }) {
  return <AdminTutor tutorId={(await params).tutorId} />;
}
