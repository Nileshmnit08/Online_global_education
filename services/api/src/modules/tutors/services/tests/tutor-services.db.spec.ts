/**
 * Teaching services against the real schema (EDU-WEB-026): the in-memory tests cannot show that the queries match the
 * tables, that one tutor cannot reach another's records, or that a course link is limited to the tutor's own courses.
 * Runs only when TEST_DATABASE_URL points at a LOCAL throwaway PostgreSQL built from infra/database/migrations.
 */
import { PrismaService } from '../../../../database/prisma.service';
import { TutorWorkspaceService } from '../../../tutor-workspace/tutor-workspace.service';
import { TutorAvailabilityRepository } from '../../availability/tutor-availability.repository';
import { TutorsRepository } from '../../tutors.repository';
import { TutorServicePricingService } from '../tutor-service-pricing.service';
import { TutorServicesRepository } from '../tutor-services.repository';
import { TutorServicesService } from '../tutor-services.service';

const url = process.env.TEST_DATABASE_URL;
if (url && !['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local throwaway database.');
}

(url ? describe : describe.skip)('teaching services (real database)', () => {
  let prisma: PrismaService;
  let services: TutorServicesService;
  const run = `ts${Date.now().toString(36)}`;
  let subjectId: string;
  let pathwayId: string;
  let mine: string;
  let theirs: string;

  interface Tutor { userId: string; tutorId: string }
  let meera: Tutor, ravi: Tutor, adminId: string;

  const id = async (sql: string, ...args: unknown[]) => (await prisma.$queryRawUnsafe<{ id: string }[]>(sql, ...args))[0].id;
  const exec = (sql: string, ...args: unknown[]) => prisma.$executeRawUnsafe(sql, ...args);
  const user = (name: string) => id(`insert into users (email, normalized_email, password_hash, account_status) values ($1,$1,'x','ACTIVE') returning id::text`, `${run}-${name}@example.test`);

  const tutor = async (name: string, courseId: string, status = 'APPROVED'): Promise<Tutor> => {
    const userId = await user(name);
    const tutorId = await id(`insert into tutor_profiles (user_id, verification_status) values ($1::uuid,$2) returning id::text`, userId, status);
    await exec(`insert into tutor_subject_expertise (tutor_id, education_pathway_id, subject_id, course_id) values ($1::uuid,$2::uuid,$3::uuid,$4::uuid)`, tutorId, pathwayId, subjectId, courseId);
    return { userId, tutorId };
  };
  const course = (code: string, status: string) =>
    id(`insert into courses (course_code, title, slug, subject_id, status, updated_at, estimated_duration_hours) values ($1,$1,$1,$2::uuid,$3,now(),6) returning id::text`, code, subjectId, status);
  const draft = (t: Tutor, extra: Record<string, unknown> = {}) =>
    services.createService(t.userId, { serviceTitle: 'One-to-one algebra', serviceType: 'ONE_TO_ONE', teachingFormat: 'LIVE_ONLINE', academicPathwayId: pathwayId, subjectId, ...extra });

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    prisma = new PrismaService();
    await prisma.$connect();
    services = new TutorServicesService(
      new TutorServicesRepository(prisma), new TutorsRepository(prisma), new TutorAvailabilityRepository(prisma),
      new TutorServicePricingService(new TutorServicesRepository(prisma)), prisma,
    );
    subjectId = await id(`insert into subjects (code, name, subject_category, updated_at) values ($1,'Services','GENERAL',now()) returning id::text`, run);
    pathwayId = await id(`select id::text from education_pathways limit 1`);
    mine = await course(`${run}-mine`, 'PUBLISHED');
    theirs = await course(`${run}-theirs`, 'DRAFT');
    meera = await tutor('meera', mine);
    ravi = await tutor('ravi', theirs);
    adminId = await user('admin');
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  it('saves a service, its price and its approval, and lists it back to its own tutor only', async () => {
    expect((await services.listMyServices(meera.userId)).services).toEqual([]);
    const { service } = await draft(meera, { courseId: mine });
    await expect(services.submitForPublication(meera.userId, service.id)).rejects.toThrow('pricing');
    await services.createPricing(meera.userId, service.id, { pricingModel: 'PER_SESSION', amountMinor: 50000, currencyCode: 'INR' });
    await services.submitForPublication(meera.userId, service.id);
    await services.approveService(adminId, service.id, {});

    const listed = (await services.listMyServices(meera.userId)).services;
    expect(listed).toEqual([expect.objectContaining({
      id: service.id, courseId: mine, publicationStatus: 'APPROVED', serviceStatus: 'ACTIVE',
      activePricing: expect.objectContaining({ amountMinor: 50000, currencyCode: 'INR' }),
    })]);
    expect((await services.listMyServices(ravi.userId)).services).toEqual([]);
  });

  it('refuses another tutor every read and write on it', async () => {
    const id_ = (await services.listMyServices(meera.userId)).services[0].id;
    for (const attempt of [
      () => services.getServiceDetail(ravi.userId, id_),
      () => services.getPricing(ravi.userId, id_),
      () => services.updateService(ravi.userId, id_, { serviceTitle: 'Taken over' }),
      () => services.createPricing(ravi.userId, id_, { pricingModel: 'PER_SESSION', amountMinor: 1, currencyCode: 'INR' }),
      () => services.deactivateService(ravi.userId, id_),
      () => services.activateService(ravi.userId, id_),
      () => services.archiveDraftService(ravi.userId, id_),
    ]) {
      await expect(attempt()).rejects.toThrow('another tutor');
    }
  });

  it('links only a course the tutor teaches', async () => {
    await expect(draft(meera, { courseId: theirs })).rejects.toThrow('a course you teach');
    expect((await services.listMyServices(meera.userId)).services).toHaveLength(1);
  });

  it('deactivates and reactivates an approved service, and never activates an unapproved one', async () => {
    const id_ = (await services.listMyServices(meera.userId)).services[0].id;
    await expect(services.activateService(meera.userId, id_)).rejects.toThrow('deactivated service');
    expect((await services.deactivateService(meera.userId, id_)).serviceStatus).toBe('INACTIVE');
    expect((await services.activateService(meera.userId, id_)).serviceStatus).toBe('ACTIVE');

    const { service } = await draft(ravi);
    await services.deactivateService(ravi.userId, service.id);
    await expect(services.activateService(ravi.userId, service.id)).rejects.toThrow('approved');
  });

  it('reports each tutor’s own courses with lesson count and duration', async () => {
    const workspace = new TutorWorkspaceService(prisma);
    expect(await workspace.courses(meera.userId)).toEqual([expect.objectContaining({ courseId: mine, status: 'PUBLISHED', enrolledCount: 0, lessonCount: 0, estimatedDurationHours: 6 })]);
    expect((await workspace.courses(ravi.userId)).map((c) => c.courseId)).toEqual([theirs]);
  });
});
