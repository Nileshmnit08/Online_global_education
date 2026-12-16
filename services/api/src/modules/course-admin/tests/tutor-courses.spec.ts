import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { TutorCoursesService } from '../tutor-courses.service';

function makePrisma(overrides: Record<string, unknown> = {}) {
  const tx = {
    course: { create: jest.fn().mockResolvedValue({ id: 'course-1', title: 'IGCSE Algebra', status: 'DRAFT' }) },
    courseVersion: {
      create: jest.fn().mockResolvedValue({ id: 'ver-1', versionNumber: 1, status: 'DRAFT' }),
      update: jest.fn().mockResolvedValue({ id: 'ver-1', status: 'IN_REVIEW' }),
    },
    tutorSubjectExpertise: { update: jest.fn(), create: jest.fn() },
    academicUnit: { create: jest.fn().mockResolvedValue({ id: 'unit-1' }) },
    learningObjective: { createMany: jest.fn() },
    courseModule: { createManyAndReturn: jest.fn(async ({ data }: { data: { sequenceNumber: number }[] }) => data.map((d) => ({ id: `mod-${d.sequenceNumber}`, sequenceNumber: d.sequenceNumber }))) },
    courseLesson: { createManyAndReturn: jest.fn(async ({ data }: { data: { moduleId: string; sequenceNumber: number }[] }) => data.map((d) => ({ id: `les-${d.moduleId}-${d.sequenceNumber}`, moduleId: d.moduleId, sequenceNumber: d.sequenceNumber }))) },
    lessonContentBlock: { createMany: jest.fn() },
    contentPublicationReview: { create: jest.fn().mockResolvedValue({ id: 'rev-1' }) },
    contentAuditLog: { create: jest.fn() },
  };
  const prisma = {
    tutorProfile: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'tp-1',
        userId: 'tutor-1',
        languages: [{ languageCode: 'en' }],
        subjectExpertise: [
          {
            id: 'exp-1',
            tutorId: 'tp-1',
            educationPathwayId: 'pw-1',
            subjectId: 'sub-math',
            courseId: null,
            educationLevelId: 'lvl-1',
            expertiseDescription: 'Algebra',
            experienceYears: 5,
          },
        ],
      }),
    },
    subject: { findMany: jest.fn().mockResolvedValue([{ id: 'sub-math', name: 'Mathematics' }]) },
    educationLevel: { findMany: jest.fn().mockResolvedValue([{ id: 'lvl-1', name: 'Grade 10' }]) },
    // The courses the tutor teaches come from one raw query (`tutorCourseIds`).
    $queryRaw: jest.fn().mockResolvedValue([{ course_id: 'course-1' }]),
    course: { findUnique: jest.fn() },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    ...overrides,
  };
  return { prisma: prisma as unknown as PrismaService, raw: prisma, tx };
}

describe('TutorCoursesService', () => {
  it('returns declared tutor expertise and profile languages', async () => {
    const { prisma } = makePrisma();
    const svc = new TutorCoursesService(prisma);
    const res = await svc.options('tutor-1');
    expect(res.hasExpertise).toBe(true);
    expect(res.expertise[0].subjectName).toBe('Mathematics');
    expect(res.languages).toEqual(['en']);
  });

  it('lists each subject and level once, however many courses the tutor has created', async () => {
    const row = (id: string, courseId: string | null, subjectId = 'sub-math') => ({
      id, tutorId: 'tp-1', educationPathwayId: 'pw-1', subjectId, courseId, educationLevelId: 'lvl-1', expertiseDescription: null, experienceYears: 5,
    });
    const { prisma } = makePrisma({
      tutorProfile: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'tp-1', userId: 'tutor-1', languages: [],
          // Each created course added a linked copy of the declared row; the declared one is not first.
          subjectExpertise: [row('c1', 'course-1'), row('c2', 'course-2'), row('declared', null), row('c3', 'course-3'), row('other', null, 'sub-phys')],
        }),
      },
      subject: { findMany: jest.fn().mockResolvedValue([{ id: 'sub-math', name: 'Mathematics' }, { id: 'sub-phys', name: 'Physics' }]) },
    });
    const res = await new TutorCoursesService(prisma).options('tutor-1');
    expect(res.expertise.map((e) => e.id).sort()).toEqual(['declared', 'other']);
  });

  it('creates a DRAFT course under declared expertise and links expertise', async () => {
    const { prisma, tx } = makePrisma();
    const svc = new TutorCoursesService(prisma);
    const created = await svc.createDraft('tutor-1', {
      title: 'IGCSE Algebra',
      subjectId: 'sub-math',
      description: 'Complete foundational algebra course for IGCSE learners.',
      learningOutcomes: ['Solve linear and quadratic equations'],
      modules: [{ title: 'Module 1', lessons: [{ title: 'Variables', durationMinutes: 20 }] }],
    });
    expect(created.status).toBe('DRAFT');
    expect(tx.course.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'DRAFT' }) }));
    expect(tx.tutorSubjectExpertise.update).toHaveBeenCalled();
    expect(tx.contentAuditLog.create).toHaveBeenCalled();
  });

  it('writes outcomes, modules, lessons and lesson text with one insert each, however large the draft (EDU-PERF-004)', async () => {
    const { prisma, tx } = makePrisma();
    await new TutorCoursesService(prisma).createDraft('tutor-1', {
      title: 'IGCSE Algebra',
      subjectId: 'sub-math',
      description: 'Complete foundational algebra course for IGCSE learners.',
      learningOutcomes: ['Solve linear equations', ' ', 'Factorise quadratics'],
      modules: [
        { title: 'M1', lessons: [{ title: 'L1', summary: 'Intro text', durationMinutes: 10 }, { title: 'L2' }] },
        { title: 'M2', lessons: [{ title: 'L3', summary: 'More text' }] },
      ],
    });
    expect(tx.learningObjective.createMany).toHaveBeenCalledTimes(1);
    expect((tx.learningObjective.createMany.mock.calls[0][0] as { data: unknown[] }).data).toHaveLength(2); // blank outcome skipped
    expect(tx.courseModule.createManyAndReturn).toHaveBeenCalledTimes(1);
    expect(tx.courseLesson.createManyAndReturn).toHaveBeenCalledTimes(1);
    const lessons = (tx.courseLesson.createManyAndReturn.mock.calls[0][0] as { data: { moduleId: string; title: string; status: string; sequenceNumber: number }[] }).data;
    expect(lessons.map((l) => [l.moduleId, l.title, l.sequenceNumber])).toEqual([['mod-1', 'L1', 1], ['mod-1', 'L2', 2], ['mod-2', 'L3', 1]]);
    expect(lessons.every((l) => l.status === 'DRAFT')).toBe(true);
    // Only lessons with text get a content block, attached to the right lesson.
    expect(tx.lessonContentBlock.createMany).toHaveBeenCalledTimes(1);
    const blocks = (tx.lessonContentBlock.createMany.mock.calls[0][0] as { data: { lessonId: string; title: string }[] }).data;
    expect(blocks.map((b) => [b.lessonId, b.title])).toEqual([['les-mod-1-1', 'L1'], ['les-mod-2-1', 'L3']]);
  });

  it('rejects course creation for a subject outside tutor expertise', async () => {
    const { prisma } = makePrisma();
    const svc = new TutorCoursesService(prisma);
    await expect(
      svc.createDraft('tutor-1', { title: 'Chemistry 101', subjectId: 'sub-chem' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects submission when readiness checks fail and submits when complete', async () => {
    const { prisma, raw, tx } = makePrisma();
    const svc = new TutorCoursesService(prisma);

    raw.course.findUnique.mockResolvedValueOnce({
      id: 'course-1',
      title: 'IGCSE Algebra',
      description: 'Too short',
      subjectId: 'sub-math',
      educationLevelId: 'lvl-1',
      versions: [{ id: 'ver-1', status: 'DRAFT', modules: [] }],
    });
    await expect(svc.submitForApproval('tutor-1', 'course-1', {})).rejects.toThrow(BadRequestException);

    raw.course.findUnique.mockResolvedValueOnce({
      id: 'course-1',
      title: 'IGCSE Algebra',
      description: 'Complete foundational algebra course for IGCSE learners.',
      subjectId: 'sub-math',
      educationLevelId: 'lvl-1',
      versions: [
        {
          id: 'ver-1',
          status: 'DRAFT',
          modules: [{ title: 'Module 1', lessons: [{ title: 'L1', contentBlocks: [{ id: 'b1' }], resourceLinks: [] }] }],
        },
      ],
    });
    const submitted = await svc.submitForApproval('tutor-1', 'course-1', { notes: 'Ready for review' });
    expect(submitted.submitted).toBe(true);
    expect(submitted.status).toBe('IN_REVIEW');
    expect(tx.contentPublicationReview.create).toHaveBeenCalled();
  });
});
