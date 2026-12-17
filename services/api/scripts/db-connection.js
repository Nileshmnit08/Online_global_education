/**
 * Checks the database connection in services/api/.env and, when the password is wrong, replaces it safely.
 * Prints the shape of the connection and the outcome, never the password, the user, the host or the full URL.
 *
 *   node scripts/db-connection.js check          read-only: describes DATABASE_URL and runs SELECT 1 through Prisma
 *   node scripts/db-connection.js set-password   asks for the password with hidden input, percent-encodes it, tests it
 *                                                with SELECT 1 and only then rewrites the password in .env
 *
 * It never writes to the database and never touches Prisma schema or migrations.
 */
const fs = require('node:fs');
const path = require('node:path');
const { Writable } = require('node:stream');
const { createInterface } = require('node:readline');

const ENV_FILE = path.resolve(__dirname, '../.env');

/** Describes a connection string without exposing any part of the credentials, project ref or host. */
function describeDatabaseUrl(raw) {
  let url;
  try {
    url = new URL(String(raw).trim().replace(/^["']|["']$/g, ''));
  } catch {
    return { parseable: false };
  }
  const user = decodeURIComponent(url.username);
  const [role, ...ref] = user.split('.');
  const query = Object.fromEntries(url.searchParams.entries());
  const port = url.port || '5432';
  const pooler = /\.pooler\.supabase\.com$/.test(url.hostname);
  return {
    parseable: true,
    protocol: url.protocol.replace(':', ''),
    host: pooler ? 'supabase-pooler' : /^db\..+\.supabase\.co$/.test(url.hostname) ? 'supabase-direct' : 'other',
    region: (url.hostname.match(/^aws-\d+-([a-z0-9-]+)\.pooler/) || [])[1] ?? null,
    port,
    poolerMode: pooler ? (port === '5432' ? 'session' : port === '6543' ? 'transaction' : 'unknown') : null,
    userForm: pooler ? (ref.length ? `${role}.<project-ref>` : `${role} (missing .<project-ref> suffix)`) : '<user>',
    passwordPresent: url.password.length > 0,
    database: url.pathname.replace(/^\//, '') || null,
    parameters: Object.keys(query).sort(),
    pgbouncerFlag: query.pgbouncer ?? null,
  };
}

/** Replaces only the password of a connection string, percent-encoding every reserved character. */
function withPassword(raw, password) {
  const value = String(raw).trim().replace(/^["']|["']$/g, '');
  const schemeEnd = value.indexOf('://') + 3;
  const at = value.lastIndexOf('@');
  if (schemeEnd < 3 || at <= schemeEnd) throw new Error('DATABASE_URL has no user information to update.');
  const user = value.slice(schemeEnd, at).split(':')[0];
  return `${value.slice(0, schemeEnd)}${user}:${encodeURIComponent(password)}${value.slice(at)}`;
}

/** Rewrites the single DATABASE_URL line, keeping its quoting, other lines and line endings untouched. */
function replaceDatabaseUrlLine(envText, newUrl) {
  const pattern = /^(\s*(?:export\s+)?DATABASE_URL\s*=\s*)(["']?)[^\r\n]*$/gm;
  if ((envText.match(pattern) || []).length !== 1) throw new Error('Expected exactly one DATABASE_URL line in .env.');
  // A replacer function keeps "$&" and similar sequences in the value literal.
  return envText.replace(pattern, (_all, lead, quote) => `${lead}${quote}${newUrl}${quote}`);
}

function readDatabaseUrl(envText) {
  const lines = envText.split(/\r?\n/).filter((l) => /^\s*(?:export\s+)?DATABASE_URL\s*=/.test(l));
  if (!lines.length) return null;
  return lines[lines.length - 1].replace(/^\s*(?:export\s+)?DATABASE_URL\s*=/, '').trim().replace(/^["']|["']$/g, '');
}

/** Prisma initialization errors often carry no code property; the code is then read from the message, which is never printed. */
function errorCodeOf(error) {
  const code = error.errorCode || error.code;
  if (code) return code;
  const text = String(error.message || '');
  if (/Authentication failed|credentials .* are not valid/i.test(text)) return 'P1000';
  if (/Can't reach database server/i.test(text)) return 'P1001';
  if (/Timed out|timeout/i.test(text)) return 'P1002';
  return null;
}

/** Runs SELECT 1 through Prisma. Reports only the error class and code, because driver messages can quote values. */
async function probe(url) {
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient({ datasources: { db: { url } }, log: [] });
  const started = Date.now();
  try {
    const rows = await prisma.$queryRaw`SELECT 1 AS ok`;
    return { ok: Number(rows[0].ok) === 1, ms: Date.now() - started };
  } catch (error) {
    return { ok: false, name: error.name, code: errorCodeOf(error), ms: Date.now() - started };
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
}

const MEANING = {
  P1000: 'authentication failed: the database rejected the user or password',
  P1001: 'the database server could not be reached',
  P1002: 'the database server timed out',
  P1017: 'the server closed the connection',
};

function report(result) {
  if (result.ok) return console.log(`SELECT 1: PASS (${result.ms} ms)`);
  console.log(`SELECT 1: FAIL ${result.name} ${result.code ?? ''} - ${MEANING[result.code] ?? 'see Prisma error code reference'}`.trim());
}

function askHidden(question) {
  let muted = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!muted) process.stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
    muted = true;
  });
}

async function main(command) {
  if (!fs.existsSync(ENV_FILE)) throw new Error('services/api/.env does not exist.');
  const envText = fs.readFileSync(ENV_FILE, 'utf8');
  const current = readDatabaseUrl(envText);
  if (!current) throw new Error('DATABASE_URL is not set in services/api/.env.');
  console.log('Connection:', JSON.stringify(describeDatabaseUrl(current)));

  if (command === 'check') {
    const result = await probe(current);
    report(result);
    process.exitCode = result.ok ? 0 : 1;
    return;
  }

  if (command === 'set-password') {
    if (!process.stdin.isTTY) throw new Error('Run this in an interactive terminal so the password can be typed hidden.');
    const first = await askHidden('New database password (hidden): ');
    if (!first) throw new Error('The password is empty.');
    if (first !== (await askHidden('Repeat password (hidden): '))) throw new Error('The passwords do not match.');
    const candidate = withPassword(current, first);
    const result = await probe(candidate);
    report(result);
    if (!result.ok) {
      console.log('.env was NOT changed.');
      process.exitCode = 1;
      return;
    }
    const tmp = `${ENV_FILE}.tmp`;
    fs.writeFileSync(tmp, replaceDatabaseUrlLine(envText, candidate));
    fs.renameSync(tmp, ENV_FILE);
    console.log('services/api/.env updated: the password in DATABASE_URL was replaced and verified.');
    return;
  }

  throw new Error('Usage: node scripts/db-connection.js check | set-password');
}

module.exports = { describeDatabaseUrl, withPassword, replaceDatabaseUrlLine, readDatabaseUrl };

if (require.main === module) {
  main(process.argv[2]).catch((error) => {
    console.error(`Failed: ${error.message}`);
    process.exitCode = 1;
  });
}
