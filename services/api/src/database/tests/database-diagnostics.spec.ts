import { categorize, describeDatabaseError, formatDatabaseError, sanitizeMessage } from '../database-diagnostics';

const PASSWORD = 'S3cret%40Pass!word';
const env = {
  NODE_ENV: 'production',
  VERCEL_ENV: 'production',
  DATABASE_URL: `postgresql://postgres.abcdefghijklmnopqrst:${encodeURIComponent(PASSWORD)}@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1`,
  JWT_ACCESS_SECRET: 'jwt-access-secret-value-123456',
  EMAIL_API_KEY: 'key-abcdef123456',
} as NodeJS.ProcessEnv;

const prismaError = (message: string, errorCode?: string, name = 'PrismaClientInitializationError') =>
  Object.assign(new Error(message), { name, ...(errorCode ? { errorCode } : {}) });

describe('sanitizeMessage', () => {
  it('removes the connection string, its parts and secret env values', () => {
    const text = sanitizeMessage(
      `Can't reach database server at aws-0-ap-south-1.pooler.supabase.com:6543 user postgres.abcdefghijklmnopqrst ` +
        `password ${PASSWORD} url ${env.DATABASE_URL} jwt ${env.JWT_ACCESS_SECRET} key ${env.EMAIL_API_KEY}`,
      env,
    );
    for (const secret of [PASSWORD, encodeURIComponent(PASSWORD), 'abcdefghijklmnopqrst', 'pooler.supabase.com', env.JWT_ACCESS_SECRET!, env.EMAIL_API_KEY!, 'postgresql://']) {
      expect(text).not.toContain(secret);
    }
    expect(text).toContain("Can't reach database server");
  });

  it('removes unknown connection strings and host names', () => {
    const text = sanitizeMessage('failed postgresql://user:pw@other-host:5432/db and db.zzzzzzzzzzzzzzzzzzzz.supabase.co password=hunter2', {});
    expect(text).not.toMatch(/pw@|other-host|zzzz|hunter2/);
  });

  it('keeps it short and drops the Prisma call preamble', () => {
    const text = sanitizeMessage('Invalid `prisma.user.findUnique()` invocation in /var/task/x.js:10\n\nreal reason\n' + 'x'.repeat(1000), {});
    expect(text).not.toContain('invocation');
    expect(text.length).toBeLessThanOrEqual(301);
  });
});

describe('categorize', () => {
  it.each([
    ['P1000', 'Authentication failed against database server', 'authentication'],
    ['28P01', 'password authentication failed for user', 'authentication'],
    [null, 'FATAL: Tenant or user not found', 'authentication'],
    ['P1001', "Can't reach database server", 'network'],
    ['ECONNREFUSED', 'connect ECONNREFUSED', 'network'],
    ['ENOTFOUND', 'getaddrinfo ENOTFOUND', 'network'],
    ['P1002', 'The database server was reached but timed out', 'timeout'],
    ['P1008', 'Operations timed out', 'timeout'],
    ['P2024', 'Timed out fetching a new connection from the connection pool', 'pool_exhaustion'],
    [null, 'FATAL: remaining connection slots are reserved', 'pool_exhaustion'],
    [null, 'sorry, too many clients already', 'pool_exhaustion'],
    ['P9999', 'something nobody has seen before', 'unknown'],
    [null, '', 'unknown'],
  ])('%s / %s -> %s', (code, message, expected) => {
    expect(categorize(code, message)).toBe(expected);
  });
});

describe('describeDatabaseError', () => {
  it('reports name, code, category, environment and time without any secret', () => {
    const report = describeDatabaseError(
      prismaError(`Can't reach database server at ${env.DATABASE_URL}`, 'P1001'),
      env,
      new Date('2026-12-12T10:00:00Z'),
    );
    expect(report).toMatchObject({ name: 'PrismaClientInitializationError', code: 'P1001', category: 'network', environment: 'production', timestamp: '2026-12-12T10:00:00.000Z' });
    const line = formatDatabaseError(report);
    expect(line).toContain('category=network');
    expect(line).toContain('code=P1001');
    expect(line).not.toMatch(/S3cret|abcdefghijklmnopqrst|pooler\.supabase|postgresql:\/\//);
  });

  it('reads code from a Known request error and from a Node error', () => {
    expect(describeDatabaseError(Object.assign(new Error('x'), { code: 'P2024' }), env).code).toBe('P2024');
    expect(describeDatabaseError(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }), env).category).toBe('network');
  });

  it('keeps an unrecognised error as unknown and survives non-Error throws', () => {
    expect(describeDatabaseError(prismaError('weird', 'P7777'), env).category).toBe('unknown');
    expect(describeDatabaseError('plain string failure', env)).toMatchObject({ name: 'string', code: null, category: 'unknown' });
    expect(describeDatabaseError(undefined, env).category).toBe('unknown');
  });

  it('falls back to NODE_ENV, then unknown, for the environment identifier', () => {
    expect(describeDatabaseError(new Error('x'), { NODE_ENV: 'staging' } as NodeJS.ProcessEnv).environment).toBe('staging');
    expect(describeDatabaseError(new Error('x'), {} as NodeJS.ProcessEnv).environment).toBe('unknown');
  });
});
