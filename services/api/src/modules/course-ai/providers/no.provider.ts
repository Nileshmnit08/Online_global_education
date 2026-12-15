import { AiProviderError, CourseAiProvider } from '../ai-provider';

/** The default: no vendor chosen. Generation reports "not configured"; it never fabricates content. */
export class NoProvider implements CourseAiProvider {
  readonly name = 'none';
  readonly simulated = false;
  isConfigured(): boolean {
    return false;
  }
  async complete(): Promise<string> {
    throw new AiProviderError('NOT_CONFIGURED', 'The AI assistant is not configured on this server.');
  }
}
