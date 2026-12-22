import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, applyAuth, ApiError, refreshSession, setAuthListener, signOut } from '@/lib/api';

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
const bearer = (init: RequestInit) => new Headers(init.headers).get('Authorization');
const logouts = (mock: ReturnType<typeof stubFetch>) => mock.mock.calls.filter((c) => String(c[0]).endsWith('/identity/logout'));

afterEach(() => {
  setAuthListener(() => undefined);
  applyAuth(null);
  vi.unstubAllGlobals();
});

describe('sign-out (EDU-PLATFORM-UX-002)', () => {
  it('ends the local session before the server answers', async () => {
    applyAuth(auth('t1'));
    const seen: Array<unknown> = [];
    setAuthListener((r) => seen.push(r));
    let release!: (r: Response) => void;
    stubFetch(() => new Promise<Response>((res) => (release = res)));
    const pending = signOut();
    expect(seen).toEqual([null]); // unauthenticated synchronously, server still pending
    release(ok({ loggedOut: true }));
    await expect(pending).resolves.toBe('confirmed');
  });

  it('sends one logout carrying the old token, keepalive, and no body secrets', async () => {
    applyAuth(auth('t1'));
    const mock = stubFetch(() => ok({}));
    await signOut();
    const calls = logouts(mock);
    expect(calls).toHaveLength(1);
    expect(bearer(calls[0][1])).toBe('Bearer t1');
    expect(calls[0][1].keepalive).toBe(true);
    expect(calls[0][1].method).toBe('POST');
    expect(calls[0][1].body).toBeUndefined();
  });

  it('shares one request across repeated calls', async () => {
    applyAuth(auth('t1'));
    const mock = stubFetch(() => ok({}));
    const [a, b, c] = [signOut(), signOut(), signOut()];
    await expect(Promise.all([a, b, c])).resolves.toEqual(['confirmed', 'confirmed', 'confirmed']);
    expect(logouts(mock)).toHaveLength(1);
  });

  it('reports already-ended when the server says the session is gone, without applying a refresh', async () => {
    applyAuth(auth('old'));
    const seen: Array<unknown> = [];
    setAuthListener((r) => seen.push(r));
    const mock = stubFetch((url) => (url.endsWith('/identity/refresh') ? fail(401, 'no cookie') : fail(401, 'expired')));
    await expect(signOut()).resolves.toBe('already-ended');
    expect(seen).toEqual([null]); // never restored
    expect(logouts(mock)).toHaveLength(1);
  });

  it('expired access token: silent refresh is used only to revoke, never shown as signed in', async () => {
    applyAuth(auth('old'));
    const seen: Array<unknown> = [];
    setAuthListener((r) => seen.push(r));
    const mock = stubFetch((url, init) => {
      if (url.endsWith('/identity/refresh')) return ok(auth('fresh'));
      return bearer(init) === 'Bearer fresh' ? ok({}) : fail(401, 'expired');
    });
    await expect(signOut()).resolves.toBe('confirmed');
    expect(seen).toEqual([null]);
    expect(logouts(mock).map((c) => bearer(c[1]))).toEqual(['Bearer old', 'Bearer fresh']);
  });

  it('retries once after a server failure, then reports unconfirmed', async () => {
    applyAuth(auth('t1'));
    const mock = stubFetch(() => fail(500, 'boom'));
    await expect(signOut()).resolves.toBe('unconfirmed');
    expect(logouts(mock)).toHaveLength(2);
  }, 10_000);

  it('reports unconfirmed (never throws) when the network is down, and stays signed out', async () => {
    applyAuth(auth('t1'));
    const seen: Array<unknown> = [];
    setAuthListener((r) => seen.push(r));
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(signOut()).resolves.toBe('unconfirmed');
    expect(seen).toEqual([null]);
  }, 10_000);

  it('aborts in-flight requests with SIGNED_OUT', async () => {
    applyAuth(auth('t1'));
    stubFetch((url, init) =>
      url.endsWith('/identity/logout')
        ? ok({})
        : new Promise<Response>((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
    );
    const slow = api('/slow').then(() => null, (e: ApiError) => e);
    await Promise.resolve();
    void signOut();
    const err = await slow;
    expect(err?.code).toBe('SIGNED_OUT');
  });

  it('a refresh that was in flight cannot restore the session', async () => {
    applyAuth(auth('old'));
    const seen: Array<unknown> = [];
    setAuthListener((r) => seen.push(r));
    let releaseRefresh!: (r: Response) => void;
    stubFetch((url) => (url.endsWith('/identity/refresh') ? new Promise<Response>((res) => (releaseRefresh = res)) : ok({})));
    const refreshing = refreshSession();
    await new Promise((r) => setTimeout(r, 0));
    void signOut();
    releaseRefresh(ok(auth('late')));
    await expect(refreshing).resolves.toBeNull();
    expect(seen.every((r) => r === null)).toBe(true);
  });

  it('refreshSession after sign-out does nothing until the next login', async () => {
    applyAuth(auth('t1'));
    const mock = stubFetch(() => ok({}));
    await signOut();
    mock.mockClear();
    await expect(refreshSession()).resolves.toBeNull();
    expect(mock).not.toHaveBeenCalled();
    applyAuth(auth('t2')); // a new login re-enables everything
    mock.mockImplementation(async (url: string) => (url.endsWith('/identity/refresh') ? ok(auth('t3')) : ok({})));
    await expect(refreshSession()).resolves.toMatchObject({ accessToken: 't3' });
  });

  it('a second login/logout cycle works and leaves no in-flight requests behind', async () => {
    for (let i = 0; i < 3; i += 1) {
      applyAuth(auth(`t${i}`));
      const mock = stubFetch(() => ok({ n: i }));
      await expect(api('/thing')).resolves.toEqual({ n: i });
      await expect(signOut()).resolves.toBe('confirmed');
      expect(logouts(mock)).toHaveLength(1);
    }
  });
});
