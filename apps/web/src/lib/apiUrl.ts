// Where next.config.ts proxies /api/v1/*. Read when the app is built, not when it runs.
// Not a secret: it is the public address of the API.

export const DEPLOYED_API_URL = 'https://online-global-education-api.vercel.app';
export const LOCAL_API_URL = 'http://localhost:3000';

const PRIVATE_HOST = /^(localhost|0\.0\.0\.0|\[?::1\]?|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/i;

/**
 * API_URL wins when it is set. Otherwise a Vercel build proxies to the deployed API, and any other build
 * (a developer's machine, CI) to the local one. A Vercel build must never proxy to a local or private host,
 * because Vercel refuses those and every API call would then fail with a 404.
 */
export function resolveApiUrl(env: Record<string, string | undefined>): string {
  const onVercel = Boolean(env.VERCEL);
  const configured = env.API_URL?.trim().replace(/\/+$/, '');
  if (!configured) return onVercel ? DEPLOYED_API_URL : LOCAL_API_URL;

  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    throw new Error(`API_URL must be an absolute http(s) URL (got "${configured}").`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('API_URL must start with http:// or https://.');
  if (onVercel && PRIVATE_HOST.test(url.hostname)) {
    throw new Error(`API_URL points at a local or private host (${url.hostname}); Vercel cannot reach it. Set it to the deployed API URL.`);
  }
  return configured;
}
