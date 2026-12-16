'use client';

import { ErrorState } from '@/components/ui';

/**
 * A page inside the tutor area that throws while rendering. The shell (sidebar, header) is outside this boundary and
 * stays usable, and the tutor can retry the page without reloading the whole app.
 */
export default function TutorError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorState message={error.message || 'This page could not be shown.'} onRetry={reset} />;
}
