/**
 * EDU-COURSE-004: the one seam between the Course Builder and any AI vendor. The service only knows this interface;
 * replacing the vendor means writing another adapter, not touching the builder or the service.
 */
export type AiFailureCode =
  | 'NOT_CONFIGURED'
  | 'INVALID_CREDENTIALS'
  | 'TIMEOUT'
  | 'RATE_LIMITED'
  | 'UNAVAILABLE'
  | 'BAD_RESPONSE';

export class AiProviderError extends Error {
  constructor(readonly code: AiFailureCode, message: string) {
    super(message);
    this.name = 'AiProviderError';
  }
}

export interface AiCompletionRequest {
  system: string;
  user: string;
  maxTokens: number;
  timeoutMs: number;
}

export interface CourseAiProvider {
  /** Short label that is safe to log and to return to the browser ("anthropic", "simulated", "none"). */
  readonly name: string;
  /** True when a call could be attempted. A simulated provider reports `simulated` so no one mistakes it for live AI. */
  readonly simulated: boolean;
  isConfigured(): boolean;
  /** Returns the raw model text. Throws AiProviderError; never returns an empty success. */
  complete(request: AiCompletionRequest): Promise<string>;
}

export const COURSE_AI_PROVIDER = Symbol('COURSE_AI_PROVIDER');
