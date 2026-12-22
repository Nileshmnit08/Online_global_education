import { QuestionView } from '@/components/ask-tutor/question-screens';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <QuestionView role="STUDENT" id={id} />;
}
