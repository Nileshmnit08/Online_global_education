/**
 * Migration 0030 against a real database built from infra/database/migrations.
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL.
 */
import { execFileSync } from 'child_process';
import { join } from 'path';
import { PrismaService } from './prisma.service';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

const TABLES = ['assignment_submissions', 'examination_attempts', 'examination_results'];
const migration = join(__dirname, '../../../../infra/database/migrations/0030_student_foreign_keys.sql');

(url ? describe : describe.skip)('student foreign keys (real database)', () => {
  let prisma: PrismaService;
  const sql = (text: string) => prisma.$executeRawUnsafe(text);
  const apply = () =>
    execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'db', 'execute', '--url', url!, '--file', migration], {
      stdio: 'pipe',
    });
  const targets = async () =>
    (
      await prisma.$queryRawUnsafe<{ def: string }[]>(
        `select pg_get_constraintdef(oid) def from pg_constraint where conname in (${TABLES.map((t) => `'${t}_student_id_fkey'`).join(',')})`,
      )
    ).map((r) => r.def);

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
  });
  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('points all three student_id columns at users', async () => {
    const defs = await targets();
    expect(defs).toHaveLength(3);
    for (const def of defs) expect(def).toContain('REFERENCES users(id) ON DELETE CASCADE');
  });

  it('can be run again', async () => {
    expect(() => apply()).not.toThrow();
    expect(await targets()).toHaveLength(3);
  }, 60_000);

  it('aborts without changing anything when a row holds a non-user ID', async () => {
    await sql('alter table examination_attempts drop constraint examination_attempts_student_id_fkey');
    const [user] = await prisma.$queryRawUnsafe<{ id: string }[]>(
      `insert into users (email, normalized_email, password_hash) values ('orphan-${Date.now()}@example.test','orphan-${Date.now()}@example.test','x') returning id::text`,
    );
    const exam = await prisma.examination.create({
      data: { title: 'orphan check', durationMinutes: 1, startAt: new Date(), endAt: new Date(Date.now() + 3600_000), createdBy: user.id },
    });
    try {
      await sql(
        `insert into examination_attempts (examination_id, student_id, server_deadline_at) values ('${exam.id}', gen_random_uuid(), now())`,
      );
      expect(() => apply()).toThrow(/0030 aborted/);
      expect(await targets()).toHaveLength(2);
    } finally {
      await sql(`delete from examinations where id = '${exam.id}'`);
      apply();
    }
    expect(await targets()).toHaveLength(3);
  }, 60_000);
});
