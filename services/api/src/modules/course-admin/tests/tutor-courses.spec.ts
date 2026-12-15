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
    learningObjective: { create: jest.fn() },
    courseModule: { create: jest.fn().mockResolvedValue({ id: 'mod-1' }) },
    courseLesson: { create: jest.fn().mockResolvedValue({ id: 'les-1' }) },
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
    tutorSubjectExpertise: { findMany: jest.fn().mockResolvedValue([{ courseId: 'course-1' }]) },
    groupInstructor: { findMany: jest.fn().mockResolvedValue([]) },
    groupSubject: { findMany: jest.fn().mockResolvedValue([]) },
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
