import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Certificate, CourseCertificateRule, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { evaluateEligibility, isPrintable, RequirementFact } from './certificate-eligibility';
import { renderCertificate } from './certificate-pdf';
import { AdminCertificateQueryDto, SaveCertificateRuleDto } from './dto/certificates.dto';

export const ISSUER_NAME = 'Online Global Education';
const ENROLLED_STATUSES = ['ACTIVE', 'COMPLETED', 'IN_PROGRESS', 'ENROLLED'];
const UNUSABLE_EXAM = ['DRAFT', 'CANCELLED'];
const UNUSABLE_ASSIGNMENT = ['DRAFT', 'CANCELLED', 'ARCHIVED'];

const newCertificateNumber = () => `OGE-${randomBytes(16).toString('hex').toUpperCase()}`;

/** What the holder sees. Internal ids other than the certificate's own are left out. */
const forHolder = (c: Certificate) => ({
  id: c.id,
  certificateNumber: c.certificateNumber,
  recipientName: c.recipientName,
  courseTitle: c.courseTitle,
  issuerName: c.issuerName,
  completedAt: c.completedAt,
  issuedAt: c.issuedAt,
  status: c.status,
  revokedAt: c.revokedAt,
  revocationReason: c.revocationReason,
});

@Injectable()
export class CertificatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  // ---------------------------------------------------------------------------
  // Student
  // ---------------------------------------------------------------------------

  /** Certificates held, and what is still needed for courses that award one. */
  async overview(studentId: string) {
    const [certificates, enrolments] = await Promise.all([
      this.prisma.certificate.findMany({ where: { studentId }, orderBy: { issuedAt: 'desc' } }),
      this.prisma.studentCourseEnrolment.findMany({
        where: { studentId, status: { in: ENROLLED_STATUSES } },
        select: { courseId: true },
      }),
    ]);
    const held = new Set(certificates.map((c) => c.courseId));
    const rules = await this.prisma.courseCertificateRule.findMany({
      where: { isEnabled: true, courseId: { in: enrolments.map((e) => e.courseId).filter((id) => !held.has(id)) } },
    });
    const inProgress = await Promise.all(
      rules.map(async (rule) => {
        const { courseTitle, eligible, requirements } = await this.assess(studentId, rule);
        return { courseId: rule.courseId, courseTitle, eligible, requirements };
      }),
    );
    return {
      certificates: certificates.map(forHolder),
      courses: inProgress.sort((a, b) => a.courseTitle.localeCompare(b.courseTitle)),
    };
  }

  /** Issues the certificate if the student has earned it. Asking again returns the same one. */
  async claim(studentId: string, courseId: string) {
    const existing = await this.findByStudentAndCourse(studentId, courseId);
    if (existing) return this.returnExisting(existing);

    const rule = await this.prisma.courseCertificateRule.findUnique({ where: { courseId } });
    if (!rule?.isEnabled) throw new NotFoundException('This course does not award a certificate.');
    const result = await this.assess(studentId, rule);
    if (!result.eligible || !result.completedAt) {
      const missing = result.requirements.filter((r) => !r.met).map((r) => r.label);
      throw new ForbiddenException(`You have not yet earned this certificate. ${missing.join('. ')}`.trim());
    }

    try {
      const created = await this.prisma.certificate.create({
        data: {
          certificateNumber: newCertificateNumber(),
          studentId,
          courseId,
          recipientName: result.recipientName,
          courseTitle: result.courseTitle,
          issuerName: ISSUER_NAME,
          completedAt: result.completedAt,
          events: { create: { eventType: 'ISSUED', actorUserId: studentId } },
        },
      });
      return forHolder(created);
    } catch (error) {
      // Two requests at once: the unique constraint lets one through and the other returns it.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const winner = await this.findByStudentAndCourse(studentId, courseId);
        if (winner) return this.returnExisting(winner);
      }
      throw error;
    }
  }

  async getOwn(studentId: string, certificateId: string) {
    return forHolder(await this.ownCertificate(studentId, certificateId));
  }

  async downloadOwn(studentId: string, certificateId: string) {
    const certificate = await this.ownCertificate(studentId, certificateId);
    if (certificate.status !== 'ISSUED') throw new ConflictException('This certificate has been revoked and cannot be downloaded.');
    const pdf = await renderCertificate({ ...certificate, verificationUrl: this.verificationUrl(certificate.certificateNumber) });
    return { pdf, filename: `certificate-${certificate.certificateNumber}.pdf` };
  }

  /** Courses finished, lessons completed and examinations passed, from released records only. */
  async achievements(studentId: string) {
    const [progress, lessonsCompleted, results, certificates] = await Promise.all([
      this.prisma.studentCourseProgress.findMany({ where: { studentId, courseStatus: 'COMPLETED' } }),
      this.prisma.studentLessonProgress.count({ where: { studentId, lessonStatus: 'COMPLETED' } }),
      this.prisma.examinationResult.findMany({
        where: { studentId, passStatus: 'PASS', publishedAt: { not: null }, attempt: { resultStatus: 'PUBLISHED' } },
        include: { attempt: { select: { examinationId: true, examination: { select: { title: true } } } } },
        orderBy: { percentage: 'desc' },
      }),
      this.prisma.certificate.count({ where: { studentId, status: 'ISSUED' } }),
    ]);
    const courses = await this.prisma.course.findMany({
      where: { id: { in: progress.map((p) => p.courseId) } },
      select: { id: true, title: true },
    });
    // One entry per examination: the best released pass.
    const best = new Map<string, (typeof results)[number]>();
    for (const r of results) if (!best.has(r.attempt.examinationId)) best.set(r.attempt.examinationId, r);
    // A republished course keeps a progress row per version; the course is listed once.
    const completed = new Map(progress.map((p) => [p.courseId, p.completedAt]));

    return {
      certificatesEarned: certificates,
      lessonsCompleted,
      coursesCompleted: courses
        .map((c) => ({ courseId: c.id, title: c.title, completedAt: completed.get(c.id) ?? null }))
        .sort((a, b) => a.title.localeCompare(b.title)),
      examinationsPassed: [...best.values()].map((r) => ({
        attemptId: r.attemptId,
        title: r.attempt.examination.title,
        marksObtained: Number(r.marksObtained),
        totalMarks: Number(r.totalMarks),
        percentage: Number(r.percentage),
        publishedAt: r.publishedAt,
      })),
    };
  }

  // ---------------------------------------------------------------------------
  // Public verification
  // ---------------------------------------------------------------------------

  /** Only what is printed on the certificate, and whether it still stands. */
  async verify(certificateNumber: string) {
    const c = await this.prisma.certificate.findUnique({ where: { certificateNumber: certificateNumber.trim().toUpperCase() } });
    if (!c) throw new NotFoundException('No certificate has this number.');
    return {
      status: c.status === 'ISSUED' ? ('VALID' as const) : ('REVOKED' as const),
      certificateNumber: c.certificateNumber,
      recipientName: c.recipientName,
      courseTitle: c.courseTitle,
      issuerName: c.issuerName,
      completedAt: c.completedAt,
      issuedAt: c.issuedAt,
    };
  }

  // ---------------------------------------------------------------------------
  // Administration
  // ---------------------------------------------------------------------------

  async list(query: AdminCertificateQueryDto) {
    const search = query.search?.trim();
    const matching = search
      ? await this.prisma.user.findMany({
          where: { email: { contains: search, mode: 'insensitive' } },
          select: { id: true },
          take: 100,
        })
      : [];
    const rows = await this.prisma.certificate.findMany({
      where: {
        ...(query.status && { status: query.status }),
        ...(query.courseId && { courseId: query.courseId }),
        ...(search && {
          OR: [
            { certificateNumber: { contains: search, mode: 'insensitive' } },
            { recipientName: { contains: search, mode: 'insensitive' } },
            { courseTitle: { contains: search, mode: 'insensitive' } },
            { studentId: { in: matching.map((u) => u.id) } },
          ],
        }),
      },
      orderBy: { issuedAt: 'desc' },
      take: 200,
    });
    return rows.map(forHolder);
  }

  async detail(certificateId: string) {
    const certificate = await this.prisma.certificate.findUnique({
      where: { id: certificateId },
      include: { events: { orderBy: { createdAt: 'asc' } } },
    });
    if (!certificate) throw new NotFoundException('Certificate not found.');
    const profiles = await this.prisma.userProfile.findMany({
      where: { userId: { in: certificate.events.map((e) => e.actorUserId) } },
    });
    const nameOf = new Map(profiles.map((p) => [p.userId, [p.firstName, p.lastName].filter(Boolean).join(' ')]));
    return {
      ...forHolder(certificate),
      events: certificate.events.map((e) => ({
        eventType: e.eventType,
        reason: e.reason,
        createdAt: e.createdAt,
        actorUserId: e.actorUserId,
        actorName: nameOf.get(e.actorUserId) ?? null,
      })),
    };
  }

  async revoke(certificateId: string, actorUserId: string, reason: string) {
    return this.prisma.$transaction(async (tx) => {
      // Conditional, so that two revocations cannot both succeed and record two reasons.
      const { count } = await tx.certificate.updateMany({
        where: { id: certificateId, status: 'ISSUED' },
        data: { status: 'REVOKED', revokedAt: new Date(), revocationReason: reason },
      });
      if (!count) {
        const exists = await tx.certificate.count({ where: { id: certificateId } });
        if (!exists) throw new NotFoundException('Certificate not found.');
        throw new ConflictException('This certificate has already been revoked.');
      }
      await tx.certificateEvent.create({ data: { certificateId, eventType: 'REVOKED', actorUserId, reason } });
      return forHolder(await tx.certificate.findUniqueOrThrow({ where: { id: certificateId } }));
    });
  }

  /** Every course, its rule, and the examinations and assignments that can be required. */
  async listRules() {
    const [courses, rules, examinations, assignments] = await Promise.all([
      this.prisma.course.findMany({ where: { status: { not: 'ARCHIVED' } }, select: { id: true, title: true, status: true }, orderBy: { title: 'asc' } }),
      this.prisma.courseCertificateRule.findMany(),
      this.prisma.examination.findMany({ where: { courseId: { not: null }, status: { notIn: UNUSABLE_EXAM } }, select: { id: true, title: true, courseId: true } }),
      this.prisma.assignment.findMany({ where: { status: { notIn: UNUSABLE_ASSIGNMENT } }, select: { id: true, title: true, courseId: true } }),
    ]);
    const ruleOf = new Map(rules.map((r) => [r.courseId, r]));
    const forCourse = (list: { id: string; title: string; courseId: string | null }[], courseId: string) =>
      list.filter((x) => x.courseId === courseId).map(({ id, title }) => ({ id, title }));
    return courses.map((c) => ({
      courseId: c.id,
      title: c.title,
      courseStatus: c.status,
      isEnabled: ruleOf.get(c.id)?.isEnabled ?? false,
      requiredExaminationIds: ruleOf.get(c.id)?.requiredExaminationIds ?? [],
      requiredAssignmentIds: ruleOf.get(c.id)?.requiredAssignmentIds ?? [],
      examinations: forCourse(examinations, c.id),
      assignments: forCourse(assignments, c.id),
    }));
  }

  async saveRule(courseId: string, actorUserId: string, dto: SaveCertificateRuleDto) {
    const course = await this.prisma.course.findUnique({ where: { id: courseId }, select: { title: true } });
    if (!course) throw new NotFoundException('Course not found.');
    const examIds = [...new Set(dto.requiredExaminationIds)];
    const assignmentIds = [...new Set(dto.requiredAssignmentIds)];

    if (dto.isEnabled && !examIds.length) {
      throw new BadRequestException('Name at least one examination. Lesson completion alone is reported by the student.');
    }
    if (dto.isEnabled && !isPrintable(course.title)) {
      throw new BadRequestException('The course title has characters that cannot be printed on a certificate.');
    }
    const [exams, assignments] = await Promise.all([
      this.prisma.examination.count({ where: { id: { in: examIds }, courseId, status: { notIn: UNUSABLE_EXAM } } }),
      this.prisma.assignment.count({ where: { id: { in: assignmentIds }, courseId, status: { notIn: UNUSABLE_ASSIGNMENT } } }),
    ]);
    if (exams !== examIds.length) throw new BadRequestException('Every required examination must be a published examination of this course.');
    if (assignments !== assignmentIds.length) throw new BadRequestException('Every required assignment must be a published assignment of this course.');

    const data = { isEnabled: dto.isEnabled, requiredExaminationIds: examIds, requiredAssignmentIds: assignmentIds, updatedBy: actorUserId };
    const rule = await this.prisma.courseCertificateRule.upsert({ where: { courseId }, create: { courseId, ...data }, update: data });
    return {
      courseId: rule.courseId,
      isEnabled: rule.isEnabled,
      requiredExaminationIds: rule.requiredExaminationIds,
      requiredAssignmentIds: rule.requiredAssignmentIds,
    };
  }

  // ---------------------------------------------------------------------------
  // Facts
  // ---------------------------------------------------------------------------

  private async assess(studentId: string, rule: CourseCertificateRule) {
    const { courseId } = rule;
    const [course, profile, enrolments, version] = await Promise.all([
      this.prisma.course.findUniqueOrThrow({ where: { id: courseId }, select: { title: true } }),
      this.prisma.userProfile.findUnique({ where: { userId: studentId } }),
      this.prisma.studentCourseEnrolment.count({ where: { studentId, courseId, status: { in: ENROLLED_STATUSES } } }),
      this.prisma.courseVersion.findFirst({ where: { courseId, status: 'PUBLISHED' }, orderBy: { versionNumber: 'desc' } }),
    ]);

    // Counted from the lesson records, not from the stored course total, which can be out of date.
    const mandatory = version
      ? await this.prisma.courseLesson.findMany({
          where: { isMandatory: true, module: { courseVersionId: version.id } },
          select: { id: true },
        })
      : [];
    const done = await this.prisma.studentLessonProgress.findMany({
      where: { studentId, lessonStatus: 'COMPLETED', lessonId: { in: mandatory.map((l) => l.id) } },
      select: { completedAt: true },
    });
    const completionTimes = done.map((d) => d.completedAt?.getTime() ?? 0);

    const recipientName = [profile?.firstName, profile?.middleName, profile?.lastName].map((p) => p?.trim()).filter(Boolean).join(' ');
    const facts = {
      enrolled: enrolments > 0,
      recipientName,
      courseTitle: course.title,
      lessons: {
        total: mandatory.length,
        completed: done.length,
        lastCompletedAt: completionTimes.length ? new Date(Math.max(...completionTimes)) : null,
      },
      examinations: await this.examinationFacts(studentId, courseId, rule.requiredExaminationIds),
      assignments: await this.assignmentFacts(studentId, courseId, rule.requiredAssignmentIds),
    };
    return { ...evaluateEligibility(facts), recipientName, courseTitle: course.title };
  }

  private examinationFacts(studentId: string, courseId: string, ids: string[]): Promise<RequirementFact[]> {
    return Promise.all(
      ids.map(async (id) => {
        const exam = await this.prisma.examination.findFirst({ where: { id, courseId, status: { notIn: UNUSABLE_EXAM } } });
        // A held or unreleased result has no publication time or published status, and does not count.
        const pass = exam
          ? await this.prisma.examinationResult.findFirst({
              where: { studentId, passStatus: 'PASS', publishedAt: { not: null }, attempt: { examinationId: id, resultStatus: 'PUBLISHED' } },
              orderBy: { publishedAt: 'asc' },
            })
          : null;
        return { id, title: exam?.title ?? '', available: !!exam, passedAt: pass?.publishedAt ?? null };
      }),
    );
  }

  private assignmentFacts(studentId: string, courseId: string, ids: string[]): Promise<RequirementFact[]> {
    return Promise.all(
      ids.map(async (id) => {
        const assignment = await this.prisma.assignment.findFirst({ where: { id, courseId, status: { notIn: UNUSABLE_ASSIGNMENT } } });
        // The latest released evaluation is the one that stands.
        const evaluation = assignment
          ? await this.prisma.assignmentEvaluation.findFirst({
              where: { publishedAt: { not: null }, submission: { assignmentId: id, studentId } },
              orderBy: { publishedAt: 'desc' },
            })
          : null;
        const passed =
          evaluation !== null &&
          (assignment!.passingMarks === null || Number(evaluation.marksObtained) >= Number(assignment!.passingMarks));
        return { id, title: assignment?.title ?? '', available: !!assignment, passedAt: passed ? evaluation!.publishedAt : null };
      }),
    );
  }

  private findByStudentAndCourse(studentId: string, courseId: string) {
    return this.prisma.certificate.findUnique({ where: { studentId_courseId: { studentId, courseId } } });
  }

  private returnExisting(certificate: Certificate) {
    if (certificate.status !== 'ISSUED') throw new ConflictException('Your certificate for this course was revoked.');
    return forHolder(certificate);
  }

  /** Someone else's certificate is reported the same way as a missing one. */
  private async ownCertificate(studentId: string, certificateId: string) {
    const certificate = await this.prisma.certificate.findFirst({ where: { id: certificateId, studentId } });
    if (!certificate) throw new NotFoundException('Certificate not found.');
    return certificate;
  }

  private verificationUrl(certificateNumber: string) {
    const origin =
      this.config.get<string>('PUBLIC_WEB_URL') ?? this.config.get<string>('CORS_ORIGINS', 'http://localhost:3001').split(',')[0];
    return `${origin.trim().replace(/\/+$/, '')}/verify-certificate/${certificateNumber}`;
  }
}
