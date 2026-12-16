import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { fromStoredDecision, PENDING_IN_DATABASE } from '../learning-content/review-decision';
import { tutorCourseIds } from '../learning-content/tutor-course-access';
import { readinessIssues } from './course-readiness';
import { CreateTutorCourseDto, SubmitTutorCourseDto } from './dto/tutor-courses.dto';

function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 80) || 'course';
  return `${base}-${randomUUID().slice(0, 6)}`;
}

@Injectable()
export class TutorCoursesService {
  constructor(private readonly prisma: PrismaService) {}

  async options(userId: string) {
    const profile = await this.prisma.tutorProfile.findUnique({
      where: { userId },
      include: {
        languages: { orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }] },
        subjectExpertise: true,
      },
    });

    const subjectIds = [...new Set((profile?.subjectExpertise ?? []).map((e) => e.subjectId))];
    const [subjects, levels] = await Promise.all([
      subjectIds.length
        ? this.prisma.subject.findMany({ where: { id: { in: subjectIds } }, orderBy: { name: 'asc' } })
        : Promise.resolve([]),
      this.prisma.educationLevel.findMany({ orderBy: { name: 'asc' } }),
    ]);

    const subjectMap = new Map(subjects.map((s) => [s.id, s]));
    const levelMap = new Map(levels.map((l) => [l.id, l]));

    // Creating a course adds an expertise row linked to it, so a tutor with many courses has many rows for the same
    // subject. The builder needs each subject and level once: keep the declared row (not linked to a course) if there is one.
    const declared = new Map<string, NonNullable<typeof profile>['subjectExpertise'][number]>();
    for (const e of profile?.subjectExpertise ?? []) {
      const key = `${e.subjectId}:${e.educationLevelId ?? ''}`;
      const kept = declared.get(key);
      if (!kept || (kept.courseId !== null && e.courseId === null)) declared.set(key, e);
    }
    const expertise = [...declared.values()].map((e) => ({
      id: e.id,
      subjectId: e.subjectId,
      subjectName: subjectMap.get(e.subjectId)?.name ?? 'Subject',
      educationLevelId: e.educationLevelId,
      educationLevelName: e.educationLevelId ? levelMap.get(e.educationLevelId)?.name ?? null : null,
      experienceYears: e.experienceYears,
      expertiseDescription: e.expertiseDescription,
    }));

    return {
      hasProfile: !!profile,
      hasExpertise: expertise.length > 0,
      expertise,
      educationLevels: levels.map((l) => ({ id: l.id, name: l.name })),
      languages: (profile?.languages ?? []).map((l) => l.languageCode),
    };
  }

  async createDraft(userId: string, dto: CreateTutorCourseDto) {
    const profile = await this.prisma.tutorProfile.findUnique({
      where: { userId },
      include: { subjectExpertise: true },
    });
    if (!profile) {
      throw new ForbiddenException('Complete your tutor profile before creating a course.');
    }

    const matchingExpertise = profile.subjectExpertise.find((e) => e.subjectId === dto.subjectId);
    if (!matchingExpertise) {
      throw new ForbiddenException(
        'Selected subject is not in your declared tutor expertise. Update your teaching profile first.',
      );
    }

    const slug = slugify(dto.title);

    return this.prisma.$transaction(async (tx) => {
      // Server always forces DRAFT status; tutors can never self-publish.
      const course = await tx.course.create({
        data: {
          title: dto.title.trim(),
          slug,
          subjectId: dto.subjectId,
          educationLevelId: dto.educationLevelId ?? matchingExpertise.educationLevelId ?? null,
          description: dto.description?.trim() ?? null,
          difficultyLevel: dto.difficultyLevel ?? 'BEGINNER',
          estimatedDurationHours: dto.estimatedDurationHours ?? 4,
          languageCode: dto.languageCode ?? 'en',
          version: 1,
          status: 'DRAFT',
        },
      });

      const version = await tx.courseVersion.create({
        data: {
          courseId: course.id,
          versionNumber: 1,
          status: 'DRAFT',
          createdBy: userId,
          changeSummary: 'Initial tutor draft',
        },
      });

      if (matchingExpertise.courseId === null) {
        await tx.tutorSubjectExpertise.update({
          where: { id: matchingExpertise.id },
          data: { courseId: course.id },
        });
      } else {
        await tx.tutorSubjectExpertise.create({
          data: {
            tutorId: profile.id,
            educationPathwayId: matchingExpertise.educationPathwayId,
            subjectId: matchingExpertise.subjectId,
            courseId: course.id,
            educationLevelId: dto.educationLevelId ?? matchingExpertise.educationLevelId,
            expertiseDescription: matchingExpertise.expertiseDescription,
            experienceYears: matchingExpertise.experienceYears,
          },
        });
      }

      if (dto.learningOutcomes?.length) {
        const unit = await tx.academicUnit.create({
          data: {
            courseId: course.id,
            // The academic_units CHECK constraint (migration 0008) allows CHAPTER, MODULE, TOPIC and SUBTOPIC only.
            unitType: 'CHAPTER',
            unitName: 'Course Learning Outcomes',
            sequenceOrder: 1,
            status: 'DRAFT',
          },
        });
        // One insert for all outcomes (it was one per outcome).
        const outcomes = dto.learningOutcomes
          .map((o, i) => ({ code: `LO-${i + 1}`, statement: o.trim() }))
          .filter((o) => o.statement);
        if (outcomes.length) {
          await tx.learningObjective.createMany({
            data: outcomes.map((o) => ({ academicUnitId: unit.id, code: o.code, statement: o.statement })),
          });
        }
      }

      // Modules, lessons and lesson text are each written with one insert for the whole course, not one per row,
      // so the number of statements no longer grows with the size of the draft.
      if (dto.modules?.length) {
        const modules = await tx.courseModule.createManyAndReturn({
          data: dto.modules.map((m, mIdx) => ({
            // Same shape as LearningContentService.createModule, so the existing edit/review routes can find it.
            courseId: course.id,
            courseVersionId: version.id,
            title: m.title.trim(),
            description: m.description?.trim() ?? null,
            sequenceOrder: mIdx + 1,
            sequenceNumber: mIdx + 1,
            status: 'DRAFT' as const,
            createdBy: userId,
          })),
        });
        // Matched by position number, not by the order rows come back in.
        const moduleIdAt = new Map(modules.map((row) => [row.sequenceNumber, row.id]));
        const lessonRows = dto.modules.flatMap((m, mIdx) =>
          (m.lessons ?? []).map((l, lIdx) => ({
            moduleId: moduleIdAt.get(mIdx + 1) as string,
            title: l.title.trim(),
            description: l.summary?.trim() ?? null,
            lessonType: 'TEXT' as const,
            durationMinutes: l.durationMinutes ?? 15,
            sequenceNumber: lIdx + 1,
            createdBy: userId,
            status: 'DRAFT' as const,
            summaryText: l.summary?.trim() ?? '',
          })),
        );
        if (lessonRows.length) {
          const lessons = await tx.courseLesson.createManyAndReturn({
            data: lessonRows.map(({ summaryText: _summary, ...row }) => row),
          });
          const lessonIdAt = new Map(lessons.map((row) => [`${row.moduleId}:${row.sequenceNumber}`, row.id]));
          // The text the tutor wrote for the lesson is its content; without it the readiness check refuses the lesson.
          const blocks = lessonRows
            .filter((l) => l.summaryText)
            .map((l) => ({
              lessonId: lessonIdAt.get(`${l.moduleId}:${l.sequenceNumber}`) as string,
              blockType: 'TEXT' as const,
              title: l.title,
              contentPayload: { text: l.summaryText },
              sequenceNumber: 1,
            }));
          if (blocks.length) await tx.lessonContentBlock.createMany({ data: blocks });
        }
      }
      await tx.contentAuditLog.create({
        data: {
          actorUserId: userId,
          actionType: 'TUTOR_COURSE_CREATED',
          entityType: 'COURSE',
          entityId: course.id,
          details: { versionId: version.id, subjectId: dto.subjectId },
        },
      });

      return {
        courseId: course.id,
        versionId: version.id,
        title: course.title,
        status: course.status,
      };
    });
  }

  /**
   * What the tutor needs to know about their course's review. CHANGES_REQUESTED is derived, not stored:
   * the latest version is back to DRAFT and its most recent review was rejected.
   */
  async reviewStatus(userId: string, courseId: string) {
    const owned = await tutorCourseIds(this.prisma, userId, courseId);
    if (!owned.includes(courseId)) {
      throw new ForbiddenException('You are not authorized to view this course.');
    }
    const version = await this.prisma.courseVersion.findFirst({ where: { courseId }, orderBy: { versionNumber: 'desc' } });
    if (!version) throw new NotFoundException('Course not found.');
    const reviews = await this.prisma.contentPublicationReview.findMany({
      where: { contentId: version.id },
      orderBy: { submittedAt: 'desc' },
      select: { id: true, decision: true, reviewNotes: true, submittedAt: true, reviewedAt: true },
    });
    const shown = reviews.map((r) => ({ ...r, decision: fromStoredDecision(r.decision) }));
    const lifecycleStatus =
      version.status === 'DRAFT' && shown[0]?.decision === 'REJECTED' ? 'CHANGES_REQUESTED' : version.status;
    return { courseId, versionId: version.id, versionStatus: version.status, lifecycleStatus, reviews: shown };
  }

  async submitForApproval(userId: string, courseId: string, dto: SubmitTutorCourseDto) {
    const owned = await tutorCourseIds(this.prisma, userId, courseId);
    if (!owned.includes(courseId)) {
      throw new ForbiddenException('You are not authorized to submit this course.');
    }

    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        versions: {
          orderBy: { versionNumber: 'desc' },
          take: 1,
          include: {
            modules: {
              orderBy: { sequenceOrder: 'asc' },
              include: {
                lessons: {
                  orderBy: { sequenceNumber: 'asc' },
                  include: {
                    contentBlocks: true,
                    resourceLinks: { include: { resource: { select: { title: true, scanStatus: true } } } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!course) throw new NotFoundException('Course not found.');
    const latestVersion = course.versions[0];
    if (!latestVersion) throw new BadRequestException('Course has no draft version to submit.');
    if (latestVersion.status !== 'DRAFT') {
      throw new ConflictException(`This course version is ${latestVersion.status} and cannot be submitted again.`);
    }

    const issues = readinessIssues({
      title: course.title,
      description: course.description,
      subjectId: course.subjectId,
      educationLevelId: course.educationLevelId,
      modules: latestVersion.modules,
    });
    if (issues.length > 0) {
      throw new BadRequestException(issues[0]);
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.courseVersion.update({
        where: { id: latestVersion.id },
        data: { status: 'IN_REVIEW' },
      });
      const review = await tx.contentPublicationReview.create({
        data: {
          contentType: 'VERSION',
          contentId: latestVersion.id,
          courseVersionId: latestVersion.id,
          submittedBy: userId,
          decision: PENDING_IN_DATABASE,
          reviewNotes: dto.notes?.trim() || null,
        },
      });
      await tx.contentAuditLog.create({
        data: {
          actorUserId: userId,
          actionType: 'SUBMIT_CONTENT_REVIEW',
          entityType: 'VERSION',
          entityId: latestVersion.id,
          details: { courseId, reviewId: review.id },
        },
      });
      return { submitted: true, courseId, versionId: latestVersion.id, reviewId: review.id, status: 'IN_REVIEW' };
    });
  }
}
