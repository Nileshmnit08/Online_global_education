// Turns a database connection error into a log line that is safe to keep in Vercel logs.
// It reports what Prisma/Node said (error name and code) and a coarse category. Classification is a hint,
// not a diagnosis: anything it cannot place stays 'unknown'.

export type DatabaseErrorCategory = 'authentication' | 'network' | 'timeout' | 'pool_exhaustion' | 'unknown';

export interface DatabaseErrorReport {
  name: string;
  code: string | null;
  category: DatabaseErrorCategory;
  message: string;
  environment: string;
  timestamp: string;
}

const SENSITIVE_ENV_KEY = /SECRET|PASSWORD|TOKEN|API_KEY|_KEY$|DATABASE_URL|DIRECT_URL/i;
const MAX_MESSAGE_LENGTH = 300;

/** Every value that must never appear in a log: the connection string and its parts, and secret-looking env values. */
function secretValues(env: NodeJS.ProcessEnv): string[] {
  const values = new Set<string>();
  const add = (value: string | undefined | null) => {
    if (value && value.length >= 4) values.add(value);
  };
  for (const [key, value] of Object.entries(env)) {
    if (value && SENSITIVE_ENV_KEY.test(key) && value.length >= 8) add(value);
  }
  for (const key of ['DATABASE_URL', 'DIRECT_URL']) {
    const raw = env[key];
    if (!raw) continue;
    try {
      const url = new URL(raw.trim().replace(/^["']|["']$/g, ''));
      add(url.password);
      try {
        add(decodeURIComponent(url.password));
      } catch {
        // an undecodable password is still covered by the raw value above
      }
      add(url.username);
      add(url.username.split('.').slice(1).join('.')); // Supabase pooler user is "<role>.<project-ref>"
      add(url.hostname);
    } catch {
      // not a parseable URL; the whole value is covered above
    }
  }
  return [...values].sort((a, b) => b.length - a.length);
}

export function sanitizeMessage(message: unknown, env: NodeJS.ProcessEnv = process.env): string {
  let text = typeof message === 'string' ? message : String(message ?? '');
  for (const secret of secretValues(env)) text = text.split(secret).join('<redacted>');
  text = text
    .replace(/[a-z][a-z0-9+.-]*:\/\/[^\s"'`]+/gi, '<redacted-url>') // any connection string or URL
    .replace(/\b[a-z0-9-]+(\.[a-z0-9-]+)*\.(pooler\.)?supabase\.(com|co)\b/gi, '<redacted-host>')
    .replace(/(password|passwd|pwd|token|secret)\s*[=:]\s*\S+/gi, '$1=<redacted>');
  // Prisma prefixes some messages with the failing call and its arguments; keep only the first lines.
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !/^Invalid `prisma\./.test(line));
  const joined = lines.slice(0, 2).join(' | ');
  return joined.length > MAX_MESSAGE_LENGTH ? `${joined.slice(0, MAX_MESSAGE_LENGTH)}…` : joined;
}

function errorCodeOf(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const record = error as { errorCode?: unknown; code?: unknown };
  const code = record.errorCode ?? record.code;
  return typeof code === 'string' && code ? code : null;
}

export function categorize(code: string | null, message: string): DatabaseErrorCategory {
  const text = message.toLowerCase();
  if (code === 'P2024' || /too many (clients|connections)|max(imum)? (client|connection)|connection pool|remaining connection slots/.test(text)) {
    return 'pool_exhaustion';
  }
  if (code === 'P1000' || code === '28P01' || /authentication failed|password authentication|tenant or user not found|invalid password/.test(text)) {
    return 'authentication';
  }
  if (code === 'P1002' || code === 'P1008' || code === 'ETIMEDOUT' || /timed out|timeout/.test(text)) return 'timeout';
  // P1001 means Prisma could not open a session. Behind a pooler it can also hide a rejected password, so
  // this is a hint only.
  if (
    code === 'P1001' ||
    code === 'P1017' ||
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'EAI_AGAIN' ||
    code === 'ENETUNREACH' ||
    /can't reach database server|server has closed the connection|connection refused/.test(text)
  ) {
    return 'network';
  }
  return 'unknown';
}

export function describeDatabaseError(
  error: unknown,
  env: NodeJS.ProcessEnv = process.env,
  now: Date = new Date(),
): DatabaseErrorReport {
  const name = error instanceof Error && error.name ? error.name : typeof error;
  const code = errorCodeOf(error);
  const message = sanitizeMessage(error instanceof Error ? error.message : error, env);
  return {
    name,
    code,
    category: categorize(code, message),
    message,
    environment: env.VERCEL_ENV || env.NODE_ENV || 'unknown',
    timestamp: now.toISOString(),
  };
}

export function formatDatabaseError(report: DatabaseErrorReport): string {
  return [
    `category=${report.category}`,
    `name=${report.name}`,
    `code=${report.code ?? 'none'}`,
    `env=${report.environment}`,
    `at=${report.timestamp}`,
    `message="${report.message}"`,
  ].join(' ');
}
