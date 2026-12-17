/**
 * Unit tests for scripts/db-connection.js. Pure string handling with made-up credentials; no database is contacted.
 */
import { resolve } from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const script = require(resolve(__dirname, '../../../scripts/db-connection.js'));

const FAKE_PASSWORD = 'p@ss:w/rd#1%2F$&x';
const BASE = 'postgresql://postgres.abcdefghijklmnopqrst:old%40pw@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1';

describe('db-connection helpers', () => {
  it('describes the connection without exposing user ref, password or host', () => {
    const shape = script.describeDatabaseUrl(BASE);
    const text = JSON.stringify(shape);
    expect(shape).toMatchObject({
      parseable: true,
      host: 'supabase-pooler',
      region: 'ap-northeast-1',
      port: '6543',
      poolerMode: 'transaction',
      userForm: 'postgres.<project-ref>',
      database: 'postgres',
      pgbouncerFlag: 'true',
    });
    for (const secret of ['abcdefghijklmnopqrst', 'old', 'aws-0-ap-northeast-1.pooler']) expect(text).not.toContain(secret);
  });

  it('flags a pooler user that lacks the project ref suffix and treats 5432 as session mode', () => {
    const shape = script.describeDatabaseUrl('postgresql://postgres:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres');
    expect(shape.userForm).toContain('missing');
    expect(shape.poolerMode).toBe('session');
  });

  it('reports an unparseable value instead of throwing', () => {
    expect(script.describeDatabaseUrl('not a url')).toEqual({ parseable: false });
  });

  it('percent-encodes every reserved character so the URL parses back to the same password', () => {
    const next = script.withPassword(BASE, FAKE_PASSWORD);
    const parsed = new URL(next);
    expect(decodeURIComponent(parsed.password)).toBe(FAKE_PASSWORD);
    expect(parsed.username).toBe('postgres.abcdefghijklmnopqrst');
    expect(parsed.hostname).toBe('aws-0-ap-northeast-1.pooler.supabase.com');
    expect(parsed.port).toBe('6543');
    expect(parsed.pathname).toBe('/postgres');
    expect(parsed.search).toBe('?pgbouncer=true&connection_limit=1');
  });

  it('rejects a URL with no user information', () => {
    expect(() => script.withPassword('postgresql://localhost:5432/db', 'x')).toThrow('no user information');
  });

  it('rewrites only the DATABASE_URL line, keeps its quotes and CRLF endings, and keeps "$&" literal', () => {
    const env = `PORT=3000\r\nDATABASE_URL="${BASE}"\r\nJWT_ACCESS_SECRET=keep-me\r\n`;
    const next = script.withPassword(BASE, FAKE_PASSWORD);
    const out: string = script.replaceDatabaseUrlLine(env, next);
    expect(out).toBe(`PORT=3000\r\nDATABASE_URL="${next}"\r\nJWT_ACCESS_SECRET=keep-me\r\n`);
    expect(script.readDatabaseUrl(out)).toBe(next);
  });

  it('refuses to guess when DATABASE_URL is missing or duplicated', () => {
    expect(() => script.replaceDatabaseUrlLine('PORT=1\n', BASE)).toThrow('exactly one');
    expect(() => script.replaceDatabaseUrlLine(`DATABASE_URL=${BASE}\nDATABASE_URL=${BASE}\n`, BASE)).toThrow('exactly one');
    expect(script.readDatabaseUrl('PORT=1\n')).toBeNull();
  });
});
