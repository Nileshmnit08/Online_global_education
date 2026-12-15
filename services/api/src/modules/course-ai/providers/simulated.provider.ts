import { AiCompletionRequest, AiProviderError, CourseAiProvider } from '../ai-provider';

/**
 * Deterministic stand-in used ONLY for automated tests and local browser runs (COURSE_AI_PROVIDER=simulated).
 * It is not AI: it returns canned JSON per task. Every response that passes through it is labelled `simulated: true`,
 * and it refuses to exist in production so it can never pass for a live provider.
 */
export class SimulatedProvider implements CourseAiProvider {
  readonly name = 'simulated';
  readonly simulated = true;

  constructor(nodeEnv: string | undefined) {
    if (nodeEnv === 'production') throw new Error('COURSE_AI_PROVIDER=simulated is not allowed in production.');
  }

  isConfigured(): boolean {
    return true;
  }

  async complete(req: AiCompletionRequest): Promise<string> {
    const kind = /^TASK: (\w+)/m.exec(req.user)?.[1];
    const subject = /^Subject: (.+)$/m.exec(req.user)?.[1] ?? 'the subject';
    const canned = FIXTURES[kind ?? ''];
    if (!canned) throw new AiProviderError('BAD_RESPONSE', 'Simulated provider has no fixture for this task.');
    return JSON.stringify(canned(subject));
  }
}

const lesson = (n: number, subject: string) => ({
  title: `Lesson ${n}: ${subject} essentials ${n}`,
  objective: `Explain and apply the key idea ${n} of ${subject}.`,
  durationMinutes: 20 + n * 5,
});

const FIXTURES: Record<string, (subject: string) => unknown> = {
  description: (s) => ({
    overview: `[Simulated] A structured introduction to ${s} that builds confidence through guided examples and regular practice.`,
    objectives: [`Understand the core ideas of ${s}`, `Apply ${s} methods to new problems`],
    targetAudience: 'Learners who are new to the topic and want a clear, step-by-step route.',
    prerequisites: ['Basic numeracy and reading skills'],
    learningOutcomes: [`Describe the main concepts of ${s}`, `Solve routine ${s} problems independently`],
    suggestedDurationHours: 12,
  }),
  outcomes: (s) => ({ outcomes: [`Define the key terms of ${s}`, `Apply ${s} methods to routine problems`, `Evaluate the answers they obtain`] }),
  curriculum: (s) => ({
    modules: [1, 2].map((m) => ({
      title: `Module ${m}: ${s} foundations ${m}`,
      description: `[Simulated] Covers the foundations of ${s}, part ${m}.`,
      learningOutcomes: [`Explain the central ideas of part ${m}`],
      lessons: [lesson(1, s), lesson(2, s)],
    })),
  }),
  module: (s) => ({
    description: `[Simulated] Lessons that develop ${s} step by step.`,
    learningOutcomes: [`Apply the module ideas to ${s} problems`],
    lessons: [lesson(1, s), lesson(2, s), lesson(3, s)],
  }),
  lesson: (s) => ({
    introduction: `[Simulated] This lesson introduces a core idea in ${s} and why it matters.`,
    explanation: `[Simulated] Step by step, the idea is defined, illustrated and then connected to what learners already know about ${s}. Each step is checked with a short question.`,
    examples: [`Worked example 1 in ${s}, with every step shown.`, `Worked example 2 in ${s}, with a common mistake explained.`],
    keyConcepts: ['Definition', 'Method', 'Common mistakes'],
    summary: `[Simulated] The lesson defined the idea, showed the method and practised it in ${s}.`,
    practiceActivities: ['Solve three short problems, then compare with a partner.'],
    revisionPoints: ['Restate the definition', 'List the steps of the method'],
  }),
  assessment: (s) => ({
    multipleChoice: [
      { question: `[Simulated] Which statement about ${s} is correct?`, options: ['Option A', 'Option B', 'Option C', 'Option D'], correctIndex: 1, explanation: 'Option B follows from the definition.' },
    ],
    shortAnswer: [{ question: `[Simulated] State one key idea of ${s}.`, modelAnswer: 'A one-sentence statement of the idea.' }],
    descriptive: [{ question: `[Simulated] Explain how ${s} is applied in practice.`, markingGuidance: 'Award marks for definition, method and a relevant example.' }],
    exercises: [{ title: 'Practice set 1', instructions: 'Complete the five problems and check each answer.' }],
  }),
};
