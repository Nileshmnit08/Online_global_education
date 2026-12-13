import { Suspense } from 'react';
import { ExploreCatalogue } from '@/components/discovery/catalogue';
import { LoadingState } from '@/components/ui';

export default function ExplorePage() {
  return <Suspense fallback={<LoadingState label="Loading courses" />}><ExploreCatalogue /></Suspense>;
}
