// Central API client. Same approach as packages/api-client (access token in memory only,
// refresh token in an httpOnly cookie), plus timeouts, error codes and session-expiry events.

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly retryAfterMs?: number,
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

export const REQUEST_TIMEOUT_MS = 25_000;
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
  // A real sign-in ends any earlier sign-out; nothing else may reopen a session.
  if (result) loggingOut = false;
  onAuth(result);
}

// ---- Sign-out -------------------------------------------------------------------------------------------------
// Signing out has two separate parts that must not be confused:
//   1. the local part (this tab stops being authenticated): immediate, no network, cannot fail;
//   2. the server part (the session row is revoked and the refresh cookie cleared): done in the background and
//      reported honestly as confirmed, already ended, or unconfirmed.
export type RevocationOutcome = 'confirmed' | 'already-ended' | 'unconfirmed';

/** Bumped by every sign-out; a refresh that started before it must not restore the session. */
let epoch = 0;
let loggingOut = false;
/** Authenticated requests currently in flight; a sign-out aborts them. */
const inflight = new Set<AbortController>();
let pendingSignOut: Promise<RevocationOutcome> | null = null;
export const SIGN_OUT_TIMEOUT_MS = 8_000;
const SIGN_OUT_RETRY_DELAY_MS = 1_500;

const signedOut = () => new ApiError('You have been signed out.', 0, 'SIGNED_OUT');

/** End this tab's session locally: no token, no pending requests, no listeners notified later than now. */
function endLocalSession() {
  epoch += 1;
  loggingOut = true;
  for (const controller of inflight) controller.abort();
  inflight.clear();
  applyAuth(null);
}

/** Another tab signed out (the shared session hint was removed): follow it locally, without calling the server. */
export function dropLocalSession() {
  endLocalSession();
}

/** Resolves once a sign-out that is still reaching the server has finished or timed out. */
export const settleSignOut = (): Promise<void> => (pendingSignOut ? pendingSignOut.then(() => undefined) : Promise.resolve());

async function postLogout(token: string): Promise<Response> {
  return fetch(`${BASE}/identity/logout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    credentials: 'same-origin',
    // Lets the request finish even if the page is already navigating away.
    keepalive: true,
    signal: AbortSignal.timeout(SIGN_OUT_TIMEOUT_MS),
  });
}

/**
 * A token for the existing refresh cookie, used only to identify the session to revoke. It is never applied to the
 * UI. null means the server refused: there is no live session behind the cookie.
 */
async function tokenForRevocation(): Promise<string | null> {
  const run = async () => {
    const res = await fetch(`${BASE}/identity/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      credentials: 'same-origin',
      signal: AbortSignal.timeout(SIGN_OUT_TIMEOUT_MS),
    });
    if (res.status === 401 || res.status === 400 || res.status === 403) return null;
    if (!res.ok) throw new Error('refresh unavailable');
    const body = (await res.json().catch(() => null)) as { data?: { accessToken?: string } } | null;
    return body?.data?.accessToken ?? null;
  };
  return typeof navigator !== 'undefined' && navigator.locks ? navigator.locks.request('edu-token-refresh', run) : run();
}

async function revokeOnServer(token: string | null): Promise<RevocationOutcome> {
  let res = token ? await postLogout(token) : null;
  // No usable access token (expired, or never loaded): the refresh cookie still identifies the session.
  if (!res || res.status === 401) {
    const fresh = await tokenForRevocation();
    if (!fresh) return 'already-ended';
    res = await postLogout(fresh);
  }
  if (res.ok) return 'confirmed';
  if (res.status === 401) return 'already-ended';
  // A server error is retried once by the caller, then reported as unconfirmed.
  throw new Error('sign-out not accepted');
}

/**
 * Sign out. The local session ends before this function returns its promise; the promise then reports what the
 * server confirmed. Repeated calls share one operation. Never throws.
 */
export function signOut(): Promise<RevocationOutcome> {
  if (pendingSignOut) return pendingSignOut;
  const token = accessToken;
  endLocalSession();
  const attempt = () => revokeOnServer(token);
  pendingSignOut = (async (): Promise<RevocationOutcome> => {
    try {
      return await attempt();
    } catch {
      // One bounded retry for a network failure or timeout; the second failure is reported, not hidden.
      await new Promise((resolve) => setTimeout(resolve, SIGN_OUT_RETRY_DELAY_MS));
      try {
        return await attempt();
      } catch {
        return 'unconfirmed';
      }
    }
  })().finally(() => {
    pendingSignOut = null;
  });
  return pendingSignOut;
}

/** Upload a binary File via XHR with progress & abort support using the in-memory access token. */
export function apiUploadBinary(
  uploadUrl: string,
  file: File,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const target = uploadUrl.startsWith('/') || uploadUrl.startsWith('http') ? uploadUrl : `${BASE}/${uploadUrl}`;
    xhr.open('PUT', target);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    if (accessToken && target.startsWith('/')) {
      xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else {
        let message = `Upload failed (HTTP ${xhr.status}).`;
        try {
          const parsed = JSON.parse(xhr.responseText) as { message?: string | string[] };
          if (parsed?.message) message = Array.isArray(parsed.message) ? parsed.message.join(', ') : parsed.message;
        } catch {
          // ignore non-JSON error body
        }
        reject(new ApiError(message, xhr.status, 'UPLOAD_FAILED'));
      }
    };
    xhr.onerror = () => reject(new ApiError('Network error during file upload.', 0, 'NETWORK'));
    xhr.onabort = () => reject(new ApiError('Upload cancelled.', 0, 'ABORTED'));
    if (signal) {
      if (signal.aborted) {
        xhr.abort();
        return;
      }
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }
    xhr.send(file);
  });
}

async function send(path: string, init: RequestInit, tracked = true): Promise<Response> {
  const headers = new Headers(init.headers);
  // A sign-out aborts every tracked request, so none can answer into a session that has ended.
  const controller = new AbortController();
  if (tracked) inflight.add(controller);
  if (init.body) headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  try {
    const normalized = path.startsWith(`${BASE}/`) ? path.slice(BASE.length) : path === BASE ? '/' : path;
    const res = await fetch(`${BASE}${normalized}`, {
      ...init,
      headers,
      credentials: 'same-origin',
      // Whichever comes first: the time limit, or the caller no longer wanting the answer.
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS), ...(init.signal ? [init.signal] : [])]),
    });
    const date = Date.parse(res.headers.get('date') ?? '');
    // The header is cut to whole seconds and was written before the response travelled here, so the true
    // server time is at or after it. Taking the end of that second means a countdown never shows more time than is left.
    if (!Number.isNaN(date)) clockOffsetMs = date + 999 - Date.now();
    return res;
  } catch (error) {
    if (controller.signal.aborted) throw signedOut();
    // A request the caller cancelled is not a failure to report.
    if (init.signal?.aborted) throw error;
    const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
    throw new ApiError(
      timedOut ? 'The server took too long to respond.' : 'Cannot reach the server. Check your connection.',
      0,
      timedOut ? 'TIMEOUT' : 'NETWORK',
    );
  } finally {
    inflight.delete(controller);
  }
}

const UNAVAILABLE = 'The service is unavailable right now. Please try again.';

function parseRetryAfterMs(header: string | null): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000);
  const dateMs = Date.parse(header);
  if (!Number.isNaN(dateMs)) return Math.max(0, dateMs - Date.now());
  return undefined;
}

/** What to show for a failed response. Server error detail never reaches the screen. */
function failureMessage(status: number, code: string, message: unknown, details: unknown, hasEnvelope: boolean): string {
  // The API reports that it cannot reach its database.
  if (code === 'DATABASE_UNAVAILABLE') return 'Our database is temporarily unavailable. Please try again in a few minutes.';
  // No API envelope: the proxy or a gateway answered, so the API itself was never reached.
  if (!hasEnvelope && (status === 404 || status >= 500)) return 'The service could not be reached right now. Please try again later.';
  if (status === 429) return 'Too many attempts. Please wait a moment and try again.';
  if (status >= 500) return UNAVAILABLE;
  // Validation failures carry the field messages in `details`; the message itself is just "Validation failed".
  const text = Array.isArray(details) && details.length ? details : message;
  const joined = Array.isArray(text) ? text.join('. ') : text;
  return typeof joined === 'string' && joined ? joined : UNAVAILABLE;
}

async function unwrap<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) {
    const error = body?.error;
    const retryAfterMs = parseRetryAfterMs(res.headers.get('retry-after'));
    throw new ApiError(
      failureMessage(res.status, error?.code ?? 'UNKNOWN', error?.message, error?.details, Boolean(error)),
      res.status,
      error?.code ?? 'UNKNOWN',
      retryAfterMs,
    );
  }
  return body.data as T;
}

async function doRefresh(): Promise<AuthResult | null> {
  const res = await send('/identity/refresh', { method: 'POST', body: '{}' }, false);
  if (res.status === 401 || res.status === 400 || res.status === 403) return null;
  return unwrap<AuthResult>(res);
}

/**
 * Refresh tokens rotate and reuse revokes the session, so only one refresh may be in flight:
 * one promise per tab, and a Web Lock across tabs.
 */
export function refreshSession(): Promise<AuthResult | null> {
  // After a sign-out nothing may start a refresh: the cookie is being revoked and a new token would reopen the session.
  if (loggingOut) return Promise.resolve(null);
  refreshing ??= (async () => {
    const startedIn = epoch;
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    const result = locks ? await locks.request('edu-token-refresh', doRefresh) : await doRefresh();
    // A sign-out that happened while this refresh was in flight wins: its result is discarded.
    if (startedIn !== epoch) return null;
    applyAuth(result);
    return result;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function request(path: string, init: RequestInit): Promise<Response> {
  const startedIn = epoch;
  let res = await send(path, init);
  // A 401 on an authenticated call means the access token expired: refresh once and retry.
  if (res.status === 401 && accessToken && !path.startsWith('/identity/login')) {
    if (await refreshSession()) {
      if (startedIn !== epoch) throw signedOut();
      res = await send(path, init);
    }
  }
  if (startedIn !== epoch) throw signedOut();
  return res;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  return unwrap<T>(await request(path, init));
}

/** A file from the API, such as a certificate PDF. A failure still arrives in the usual envelope and throws. */
export async function apiFile(path: string): Promise<Blob> {
  const res = await request(path, {});
  if (!res.ok) await unwrap(res);
  return res.blob();
}
