import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, applyAuth, ApiError } from '@/lib/api';

const auth = (token: string) => ({
  accessToken: token,
  expiresInSeconds: 900,
  user: { id: '1', email: 'a@b.co', mobileNumber: null, accountStatus: 'ACTIVE', roles: ['STUDENT'] },
});
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const ok = (data: unknown) => reply(200, { data, meta: {}, error: null });
const fail = (status: number, message: unknown) => reply(status, { data: null, error: { code: 'X', message } });

function stubFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const mock = vi.fn(async (url: string, init: RequestInit) => handler(url, init));
  vi.stubGlobal('fetch', mock);
  return mock;
}
const failure = (promise: Promise<unknown>) => promise.then(() => null, (e: ApiError) => e);

afterEach(() => {
  applyAuth(null);
  vi.unstubAllGlobals();
});

describe('api client', () => {
  it('unwraps the data envelope and sends the bearer token', async () => {
    applyAuth(auth('t1'));
    const mock = stubFetch(() => ok({ n: 1 }));
    await expect(api('/thing')).resolves.toEqual({ n: 1 });
    expect(mock.mock.calls[0][0]).toBe('/api/v1/thing');
    await expect(api('/api/v1/thing')).resolves.toEqual({ n: 1 });
    expect(mock.mock.calls[1][0]).toBe('/api/v1/thing');
    expect(new Headers(mock.mock.calls[0][1].headers).get('Authorization')).toBe('Bearer t1');
  });

  it('refreshes once for concurrent 401s and retries both requests', async () => {
    applyAuth(auth('old'));
    let refreshes = 0;
    stubFetch((url, init) => {
      if (url.endsWith('/identity/refresh')) {
        refreshes += 1;
        return ok(auth('new'));
      }
      return new Headers(init.headers).get('Authorization') === 'Bearer new' ? ok(url) : fail(401, 'expired');
    });
    await expect(Promise.all([api('/a'), api('/b')])).resolves.toEqual(['/api/v1/a', '/api/v1/b']);
    expect(refreshes).toBe(1);
  });

  it('reports an expired session when refresh is refused', async () => {
    applyAuth(auth('old'));
    stubFetch(() => fail(401, 'Session expired'));
    expect((await failure(api('/a')))?.status).toBe(401);
  });

  it('keeps validation messages but hides server error detail', async () => {
    stubFetch(() => fail(400, ['email must be an email', 'password too short']));
    expect((await failure(api('/a')))?.message).toBe('email must be an email. password too short');
    stubFetch(() => fail(500, 'PrismaClientKnownRequestError at db.host'));
    expect((await failure(api('/a')))?.message).not.toContain('Prisma');
  });

  it('turns network failures and timeouts into readable errors', async () => {
    stubFetch(() => Promise.reject(new TypeError('failed')));
    expect((await failure(api('/a')))?.code).toBe('NETWORK');
    stubFetch(() => Promise.reject(new DOMException('slow', 'TimeoutError')));
    expect((await failure(api('/a')))?.code).toBe('TIMEOUT');
  });
});
