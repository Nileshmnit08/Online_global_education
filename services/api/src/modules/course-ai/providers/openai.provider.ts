import { AiCompletionRequest, AiProviderError, CourseAiProvider } from '../ai-provider';

export interface OpenAiProviderConfig {
  apiKey?: string;
  model: string;
  baseUrl: string;
  fetchImpl?: typeof fetch;
}

/**
 * Server-side adapter for the OpenAI Chat Completions REST API over HTTPS (no SDK dependency).
 */
export class OpenAiProvider implements CourseAiProvider {
  readonly name = 'openai';
  readonly simulated = false;

  constructor(private readonly config: OpenAiProviderConfig) {}

  isConfigured(): boolean {
    return !!this.config.apiKey;
  }

  async complete(req: AiCompletionRequest): Promise<string> {
    if (!this.config.apiKey) {
      throw new AiProviderError('NOT_CONFIGURED', 'AI provider is not configured.');
    }

    const url = `${this.config.baseUrl.replace(/\/$/, '')}/v1/chat/completions`;
    const fetchFn = this.config.fetchImpl ?? fetch;

    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), req.timeoutMs);
      let res: Response;
      try {
        res = await fetchFn(url, {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${this.config.apiKey}`,
          },
          body: JSON.stringify({
            model: this.config.model,
            max_tokens: req.maxTokens,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: req.system },
              { role: 'user', content: req.user },
            ],
          }),
        });
      } catch (e) {
        clearTimeout(timer);
        if ((e as { name?: string }).name === 'AbortError') {
          throw new AiProviderError('TIMEOUT', 'The AI provider took too long to respond.');
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 250 + Math.floor(Math.random() * 150)));
          continue;
        }
        throw new AiProviderError('UNAVAILABLE', 'The AI provider could not be reached.');
      } finally {
        clearTimeout(timer);
      }

      if (res.status === 401 || res.status === 403) {
        throw new AiProviderError('INVALID_CREDENTIALS', 'AI service authentication failed.');
      }
      if (res.status === 429) {
        throw new AiProviderError('RATE_LIMITED', 'The AI provider is rate limiting requests.');
      }
      if (res.status >= 500 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 250 + Math.floor(Math.random() * 150)));
        continue;
      }
      if (!res.ok) {
        throw new AiProviderError('UNAVAILABLE', `The AI provider returned an error (${res.status}).`);
      }

      let body: { choices?: { message?: { content?: string } }[] };
      try {
        body = (await res.json()) as typeof body;
      } catch {
        throw new AiProviderError('BAD_RESPONSE', 'The AI provider returned an unreadable response.');
      }
      const text = body.choices?.[0]?.message?.content ?? '';
      if (!text.trim()) {
        throw new AiProviderError('BAD_RESPONSE', 'The AI provider returned no content.');
      }
      return text;
    }

    throw new AiProviderError('UNAVAILABLE', 'The AI provider is temporarily unavailable.');
  }
}
