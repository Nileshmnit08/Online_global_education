/**
 * The dashboard's single-read fast path is raw SQL, so it is tested against a real database and compared with the
 * separate reads it replaces. Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL.
 */
import { randomUUID } from 'crypto';
import { PrismaService } from '../../../database/prisma.service';
import { StudentsRepository } from '../students.repository';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('student dashboard basics (real database)', () => {
  let prisma: PrismaService;
  let repo: StudentsRepository;
  const run = Date.now().toString(36);

  const newUser = async (tag: string, profile: boolean) => {
    const email = `dash-${run}-${tag}@example.test`;
    const [{ id }] = await prisma.$queryRawUnsafe<{ id: string }[]>(
      `insert into users (email, normalized_email, password_hash, email_verified_at) values ($1,$1,'x', now()) returning id::text`,
      email,
    );
    if (profile) {
      await prisma.$executeRawUnsafe(
        `insert into user_profiles (user_id, first_name, last_name, city, timezone) values ($1::uuid,'Asha','Rao','Pune','Asia/Kolkata')`,
        id,
      );
    }
    return { id, email };
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    repo = new StudentsRepository(prisma);
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('returns the account, the common profile and the student profile in one read, equal to the separate reads', async () => {
    const u = await newUser('full', true);
    const profile = await repo.getOrCreateStudentProfile(u.id);
    const basics = await repo.getDashboardBasics(u.id);

    expect(basics).not.toBeNull();
    expect(basics!.email).toBe(u.email);
    expect(basics!.emailVerifiedAt).toBeInstanceOf(Date);
    expect(basics!.mobileVerifiedAt).toBeNull();
    expect(basics!.common).toMatchObject({ firstName: 'Asha', lastName: 'Rao', city: 'Pune', timezone: 'Asia/Kolkata' });

    const separate = await prisma.userProfile.findUnique({ where: { userId: u.id } });
    expect(basics!.common).toMatchObject({ firstName: separate!.firstName, lastName: separate!.lastName, city: separate!.city });
    expect(basics!.student).toMatchObject({
      studentCode: profile.studentCode,
      onboardingStatus: profile.onboardingStatus,
      activeEnrolmentId: profile.activeEnrolmentId,
    });
  });

  it('reports a missing student profile as null so the caller creates it, and a missing common profile as null', async () => {
    const u = await newUser('bare', false);
    const basics = await repo.getDashboardBasics(u.id);
    expect(basics).toMatchObject({ email: u.email, common: null, student: null });
  });

  it('returns nothing for an unknown account, and never mixes one person with another', async () => {
    expect(await repo.getDashboardBasics(randomUUID())).toBeNull();
    const a = await newUser('a', true);
    const b = await newUser('b', true);
    await repo.getOrCreateStudentProfile(a.id);
    expect((await repo.getDashboardBasics(b.id))!.student).toBeNull();
    expect((await repo.getDashboardBasics(a.id))!.email).toBe(a.email);
  });

  it('creating a student profile twice keeps one profile (read first, write only when missing)', async () => {
    const u = await newUser('twice', true);
    const first = await repo.getOrCreateStudentProfile(u.id);
    const second = await repo.getOrCreateStudentProfile(u.id);
    expect(second.studentCode).toBe(first.studentCode);
    const [{ n }] = await prisma.$queryRawUnsafe<{ n: number }[]>(`select count(*)::int n from student_profiles where user_id = $1::uuid`, u.id);
    expect(n).toBe(1);
  });

  // EDU-TUTOR-E2E-004: a student's first GET /students/me/profile asks for this twice at once and answered 500.
  it('creating a student profile from many requests at once keeps one profile and fails none', async () => {
    // The race is narrow, so it is run for many fresh students, each asked for by several requests at once.
    const users = await Promise.all(Array.from({ length: 15 }, (_, i) => newUser(`race${i}`, true)));
    const failures: unknown[] = [];
    for (const u of users) {
      const results = await Promise.allSettled(Array.from({ length: 8 }, () => repo.getOrCreateStudentProfile(u.id)));
      failures.push(...results.filter((r) => r.status === 'rejected').map((r) => String((r as PromiseRejectedResult).reason).slice(0, 120)));
      const codes = new Set(results.filter((r) => r.status === 'fulfilled').map((r) => (r as PromiseFulfilledResult<{ studentCode: string }>).value.studentCode));
      expect(codes.size).toBe(1);
      const [{ n }] = await prisma.$queryRawUnsafe<{ n: number }[]>(`select count(*)::int n from student_profiles where user_id = $1::uuid`, u.id);
      expect(n).toBe(1);
    }
    expect(failures).toEqual([]);
  });
});
