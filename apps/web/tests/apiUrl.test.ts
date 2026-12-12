import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, applyAuth, ApiError } from '@/lib/api';
import { DEPLOYED_API_URL, LOCAL_API_URL, resolveApiUrl } from '@/lib/apiUrl';

describe('resolveApiUrl', () => {
  it('uses the local API outside Vercel when API_URL is unset', () => {
    expect(resolveApiUrl({})).toBe(LOCAL_API_URL);
  });
  it('uses the deployed API on Vercel when API_URL is unset', () => {
    expect(resolveApiUrl({ VERCEL: '1' })).toBe(DEPLOYED_API_URL);
    expect(resolveApiUrl({ VERCEL: '1', API_URL: '  ' })).toBe(DEPLOYED_API_URL);
  });
  it('lets API_URL win and trims trailing slashes', () => {
    expect(resolveApiUrl({ VERCEL: '1', API_URL: 'https://api.example.com//' })).toBe('https://api.example.com');
    expect(resolveApiUrl({ API_URL: 'http://localhost:4000' })).toBe('http://localhost:4000');
  });
  it('refuses a local or private API_URL on Vercel', () => {
    for (const host of ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://10.0.0.5', 'http://192.168.1.2', 'http://172.20.0.1', 'http://[::1]:3000']) {
      expect(() => resolveApiUrl({ VERCEL: '1', API_URL: host }), host).toThrow(/local or private/);
    }
  });
  it('rejects a value that is not an http(s) URL', () => {
    expect(() => resolveApiUrl({ API_URL: 'api.example.com' })).toThrow(/absolute/);
    expect(() => resolveApiUrl({ API_URL: 'ftp://api.example.com' })).toThrow(/http/);
  });
});

describe('failure messages', () => {
  const reply = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  const error = (status: number, code: string, message: unknown, details?: unknown) =>
    reply(status, { data: null, error: { code, message, ...(details ? { details } : {}) } });
  const failure = (promise: Promise<unknown>) => promise.then(() => null, (e: ApiError) => e);
  const stub = (res: () => Response) => vi.stubGlobal('fetch', vi.fn(async () => res()));

  afterEach(() => {
    applyAuth(null);
    vi.unstubAllGlobals();
  });

  it('says the database is unavailable', async () => {
    stub(() => error(503, 'DATABASE_UNAVAILABLE', 'Database connectivity check failed.'));
    const e = await failure(api('/identity/register', { method: 'POST', body: '{}' }));
    expect(e?.message).toMatch(/database is temporarily unavailable/);
    expect(e?.status).toBe(503);
  });

  it('says the service cannot be reached when a proxy or gateway answers without the API envelope', async () => {
    for (const status of [404, 502, 504]) {
      stub(() => reply(status, 'The page could not be found\n\nDNS_HOSTNAME_RESOLVED_PRIVATE'));
      const e = await failure(api('/identity/register', { method: 'POST', body: '{}' }));
      expect(e?.message, String(status)).toBe('The service could not be reached right now. Please try again later.');
      expect(e?.message).not.toContain('DNS_');
    }
  });

  it('keeps the generic message for an unexpected API 500 and hides its detail', async () => {
    stub(() => error(500, 'INTERNAL_SERVER_ERROR', 'PrismaClientKnownRequestError at db.internal'));
    const e = await failure(api('/x'));
    expect(e?.message).toBe('The service is unavailable right now. Please try again.');
  });

  it('shows a duplicate email as the API states it', async () => {
    stub(() => error(409, 'CONFLICT', 'An account with this email already exists'));
    expect((await failure(api('/x')))?.message).toBe('An account with this email already exists');
  });

  it('shows validation field messages from details', async () => {
    stub(() => error(400, 'BAD_REQUEST', 'Validation failed', ['password must be longer than or equal to 8 characters']));
    expect((await failure(api('/x')))?.message).toBe('password must be longer than or equal to 8 characters');
  });

  it('shows the forbidden-role message and a rate-limit message', async () => {
    stub(() => error(403, 'FORBIDDEN', 'Requested role cannot be self-assigned'));
    expect((await failure(api('/x')))?.message).toBe('Requested role cannot be self-assigned');
    stub(() => error(429, 'TOO_MANY_REQUESTS', 'ThrottlerException: Too Many Requests'));
    expect((await failure(api('/x')))?.message).toBe('Too many attempts. Please wait a moment and try again.');
  });

  it('reports a network failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    expect((await failure(api('/x')))?.message).toBe('Cannot reach the server. Check your connection.');
  });
});
