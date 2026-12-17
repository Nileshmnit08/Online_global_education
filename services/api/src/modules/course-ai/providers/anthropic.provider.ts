import { AiCompletionRequest, AiProviderError, CourseAiProvider } from '../ai-provider';

export interface AnthropicProviderConfig {
  apiKey?: string;
  model: string;
  baseUrl: string;
  fetchImpl?: typeof fetch;
}

/**
 * Server-side adapter for the Anthropic Messages API over plain HTTPS (no SDK dependency). The key is read from the
 * environment by the module and never leaves this class: not in logs, error messages or responses.
 */
export class AnthropicProvider implements CourseAiProvider {
  readonly name = 'anthropic';
  readonly simulated = false;

  constructor(private readonly config: AnthropicProviderConfig) {}

  isConfigured(): boolean {
    return !!this.config.apiKey;
  }

  async complete(req: AiCompletionRequest): Promise<string> {
    if (!this.config.apiKey) throw new AiProviderError('NOT_CONFIGURED', 'AI provider is not configured.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), req.timeoutMs);
    let res: Response;
    try {
      res = await (this.config.fetchImpl ?? fetch)(`${this.config.baseUrl.replace(/\/$/, '')}/v1/messages`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': this.config.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: this.config.model,
          max_tokens: req.maxTokens,
          system: req.system,
          messages: [{ role: 'user', content: req.user }],
        }),
      });
    } catch (e) {
      if ((e as { name?: string }).name === 'AbortError') throw new AiProviderError('TIMEOUT', 'The AI provider took too long to respond.');
      throw new AiProviderError('UNAVAILABLE', 'The AI provider could not be reached.');
    } finally {
      clearTimeout(timer);
    }

    if (res.status === 401 || res.status === 403) throw new AiProviderError('INVALID_CREDENTIALS', 'AI service authentication failed.');
    if (res.status === 429) throw new AiProviderError('RATE_LIMITED', 'The AI provider is rate limiting requests.');
    if (!res.ok) throw new AiProviderError('UNAVAILABLE', `The AI provider returned an error (${res.status}).`);

    let body: { content?: { type?: string; text?: string }[] };
    try {
      body = (await res.json()) as typeof body;
    } catch {
      throw new AiProviderError('BAD_RESPONSE', 'The AI provider returned an unreadable response.');
    }
    const text = (body.content ?? []).filter((b) => b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('');
    if (!text.trim()) throw new AiProviderError('BAD_RESPONSE', 'The AI provider returned no content.');
    return text;
  }
}
