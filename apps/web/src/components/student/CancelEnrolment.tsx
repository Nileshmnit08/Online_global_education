'use client';

import { useCancelEnrolment } from '@/hooks/discovery';
import { ConfirmButton, Problem } from '../admin-courses/shared';

export function CancelEnrolment({ enrolmentId }: { enrolmentId: string }) {
  const cancel = useCancelEnrolment(enrolmentId);
  return (
    <div className="space-y-2">
      <ConfirmButton label="Cancel enrolment" keep="Keep enrolment" question="Cancel? You will lose access to the lessons until you enrol again."
        busy={cancel.isPending} onConfirm={() => cancel.mutate()} />
      <Problem error={cancel.error} />
    </div>
  );
}
