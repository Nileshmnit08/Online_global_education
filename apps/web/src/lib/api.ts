// Central API client. Same approach as packages/api-client (access token in memory only,
// refresh token in an httpOnly cookie), plus timeouts, error codes and session-expiry events.

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface AuthResult {
  accessToken: string;
  expiresInSeconds: number;
  user: { id: string; email: string | null; mobileNumber: string | null; accountStatus: string; roles: string[] };
}

export const REQUEST_TIMEOUT_MS = 15_000;
const BASE = '/api/v1';

let accessToken: string | null = null;
let refreshing: Promise<AuthResult | null> | null = null;
let onAuth: (result: AuthResult | null) => void = () => {};
// How far the server's clock is ahead of this device's, from the Date header of the last response.
let clockOffsetMs = 0;

/** The server's current time. Deadlines are the server's, so countdowns must use this, not the device clock. */
export const serverNow = () => Date.now() + clockOffsetMs;

export function setAuthListener(listener: (result: AuthResult | null) => void) {
  onAuth = listener;
}

export function applyAuth(result: AuthResult | null) {
  accessToken = result?.accessToken ?? null;
  onAuth(result);
}

async function send(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  try {
    const res = await fetch(`${BASE}${path}`, {
      ...init,
      headers,
      credentials: 'same-origin',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const date = Date.parse(res.headers.get('date') ?? '');
    // The header is cut to whole seconds and was written before the response travelled here, so the true
    // server time is at or after it. Taking the end of that second means a countdown never shows more time than is left.
    if (!Number.isNaN(date)) clockOffsetMs = date + 999 - Date.now();
    return res;
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
    throw new ApiError(
      timedOut ? 'The server took too long to respond.' : 'Cannot reach the server. Check your connection.',
      0,
      timedOut ? 'TIMEOUT' : 'NETWORK',
    );
  }
}

async function unwrap<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) {
    const raw = body?.error?.message;
    const message = Array.isArray(raw) ? raw.join('. ') : raw;
    throw new ApiError(
      res.status >= 500 || !message ? 'The service is unavailable right now. Please try again.' : message,
      res.status,
      body?.error?.code ?? 'UNKNOWN',
    );
  }
  return body.data as T;
}

async function doRefresh(): Promise<AuthResult | null> {
  const res = await send('/identity/refresh', { method: 'POST', body: '{}' });
  if (res.status === 401 || res.status === 400 || res.status === 403) return null;
  return unwrap<AuthResult>(res);
}

/**
 * Refresh tokens rotate and reuse revokes the session, so only one refresh may be in flight:
 * one promise per tab, and a Web Lock across tabs.
 */
export function refreshSession(): Promise<AuthResult | null> {
  refreshing ??= (async () => {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    const result = locks ? await locks.request('edu-token-refresh', doRefresh) : await doRefresh();
    applyAuth(result);
    return result;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await send(path, init);
  // A 401 on an authenticated call means the access token expired: refresh once and retry.
  if (res.status === 401 && accessToken && !path.startsWith('/identity/login')) {
    if (await refreshSession()) res = await send(path, init);
  }
  return unwrap<T>(res);
}
