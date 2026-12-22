import { Suspense } from 'react';
import { QuestionList } from '@/components/ask-tutor/question-screens';

export default function Page() {
  return (
    <Suspense>
      <QuestionList role="STUDENT" />
    </Suspense>
  );
}
