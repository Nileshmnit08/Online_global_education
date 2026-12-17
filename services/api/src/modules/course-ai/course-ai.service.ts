import { ForbiddenException, HttpException, Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import { tutorCourseIds } from '../learning-content/tutor-course-access';
import { AiProviderError, COURSE_AI_PROVIDER, CourseAiProvider } from './ai-provider';
import { buildUserPrompt, PromptContext, SYSTEM_PROMPT } from './course-ai.prompts';
import { AiKind, parseAiResponse } from './course-ai.schemas';
import { GenerateCourseAiDto } from './dto/course-ai.dto';

const HTTP_FOR: Record<AiProviderError['code'], { status: number; code: string }> = {
  NOT_CONFIGURED: { status: 503, code: 'AI_NOT_CONFIGURED' },
  INVALID_CREDENTIALS: { status: 503, code: 'AI_INVALID_CREDENTIALS' },
  TIMEOUT: { status: 504, code: 'AI_TIMEOUT' },
  RATE_LIMITED: { status: 429, code: 'AI_RATE_LIMITED' },
  UNAVAILABLE: { status: 503, code: 'AI_UNAVAILABLE' },
  BAD_RESPONSE: { status: 502, code: 'AI_BAD_RESPONSE' },
};

const MAX_TOKENS: Record<AiKind, number> = { description: 1200, outcomes: 600, curriculum: 3500, module: 1800, lesson: 2000, assessment: 2500 };

/**
 * Generates DRAFT course content for a tutor. It is read-only with respect to courses: it writes nothing but an audit
 * row. Saving, submitting, approving and publishing stay with the existing tutor and admin endpoints.
 */
@Injectable()
export class CourseAiService implements OnModuleInit {
  private readonly logger = new Logger(CourseAiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    @Inject(COURSE_AI_PROVIDER) private readonly provider: CourseAiProvider,
  ) {}

  onModuleInit() {
    const s = this.status();
    if (s.available) {
      this.logger.log(`Course AI ready (provider=${s.provider}, simulated=${s.simulated})`);
    } else {
      this.logger.warn(`Course AI not configured (provider=${s.provider}, reason=${s.reason})`);
    }
  }

  /** Safe to show to any tutor: whether generation can run, never the key, model or URL. */
  status() {
    const available = this.provider.isConfigured();
    const reason = available
      ? this.provider.simulated
        ? 'SIMULATED'
        : 'READY'
      : this.provider.name === 'none'
        ? 'MISSING_PROVIDER'
        : 'MISSING_API_KEY';
    return { available, provider: this.provider.name, simulated: this.provider.simulated, reason };
  }

  /** The tutor must hold the subject in their expertise; a given course must be theirs and belong to that subject. */
  private async authorise(userId: string, dto: GenerateCourseAiDto) {
    const profile = await this.prisma.tutorProfile.findUnique({ where: { userId }, include: { subjectExpertise: true } });
    if (!profile) throw new ForbiddenException('Complete your tutor profile before using the AI assistant.');
    if (!profile.subjectExpertise.some((e) => e.subjectId === dto.subjectId)) {
      throw new ForbiddenException('This subject is not in your declared tutor expertise.');
    }
    if (dto.courseId) {
      const owned = await tutorCourseIds(this.prisma, userId, dto.courseId);
      if (!owned.includes(dto.courseId)) throw new ForbiddenException('You are not authorized to use the AI assistant for this course.');
      const course = await this.prisma.course.findUnique({ where: { id: dto.courseId }, select: { subjectId: true } });
      if (!course || course.subjectId !== dto.subjectId) throw new ForbiddenException('This course does not belong to the selected subject.');
    }
    const [subject, level] = await Promise.all([
      this.prisma.subject.findUnique({ where: { id: dto.subjectId }, select: { name: true } }),
      dto.educationLevelId ? this.prisma.educationLevel.findUnique({ where: { id: dto.educationLevelId }, select: { name: true } }) : null,
    ]);
    return { subjectName: subject?.name ?? 'Subject', levelName: level?.name ?? null };
  }

  async generate(userId: string, kind: AiKind, dto: GenerateCourseAiDto) {
    const names = await this.authorise(userId, dto);
    const context: PromptContext = {
      subjectName: names.subjectName,
      levelName: names.levelName,
      title: dto.title,
      description: dto.description,
      targetGrade: dto.targetGrade,
      studentLevel: dto.studentLevel,
      durationHours: dto.durationHours,
      objectives: dto.objectives,
      syllabus: dto.syllabus,
      languageCode: dto.languageCode,
      existingModules: dto.existingModules,
      moduleTitle: dto.moduleTitle,
      moduleDescription: dto.moduleDescription,
      lessonTitle: dto.lessonTitle,
      lessonObjective: dto.lessonObjective,
      questionCounts: dto.questionCounts,
      instructions: dto.instructions,
    };

    const started = Date.now();
    try {
      if (!this.provider.isConfigured()) throw new AiProviderError('NOT_CONFIGURED', 'The AI assistant is not configured on this server.');
      const raw = await this.provider.complete({
        system: SYSTEM_PROMPT,
        user: buildUserPrompt(kind, context),
        maxTokens: MAX_TOKENS[kind],
        timeoutMs: Number(this.config.get('COURSE_AI_TIMEOUT_MS')) || 45_000,
      });
      const draft = parseAiResponse(kind, raw);
      await this.audit(userId, dto, kind, 'AI_CONTENT_GENERATED', Date.now() - started);
      return { kind, draft, provider: this.provider.name, simulated: this.provider.simulated, notice: 'AI draft. Review and edit before using it. Nothing has been saved.' };
    } catch (e) {
      if (!(e instanceof AiProviderError)) throw e;
      const mapped = HTTP_FOR[e.code];
      // Metadata only: no prompt, no course text, no key.
      this.logger.warn(`course-ai ${kind} failed: ${e.code} after ${Date.now() - started}ms (provider ${this.provider.name})`);
      await this.audit(userId, dto, kind, 'AI_CONTENT_FAILED', Date.now() - started, e.code).catch(() => undefined);
      throw new HttpException({ code: mapped.code, message: e.message }, mapped.status);
    }
  }

  private async audit(userId: string, dto: GenerateCourseAiDto, kind: AiKind, actionType: string, durationMs: number, failure?: string) {
    await this.prisma.contentAuditLog.create({
      data: {
        actorUserId: userId,
        actionType,
        // A course when one exists, otherwise the tutor, so the row is always tied to who asked.
        entityType: dto.courseId ? 'COURSE' : 'TUTOR',
        entityId: dto.courseId ?? userId,
        details: { kind, provider: this.provider.name, simulated: this.provider.simulated, subjectId: dto.subjectId, durationMs, ...(failure ? { failure } : {}) },
      },
    });
    this.logger.log(`course-ai ${kind} ${failure ? 'failed' : 'ok'} in ${durationMs}ms (provider ${this.provider.name})`);
  }
}
