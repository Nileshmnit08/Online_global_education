import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  AUTHORIZATION_REPOSITORY,
  IAuthorizationRepository,
} from '../authorization/interfaces/authorization.interfaces';
import { AdminTutorDecisionDto, ReviewTutorDocumentDto } from './dto/tutors.dto';

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Validates actual file magic bytes against declared MIME type so file extensions are never trusted alone.
 */
export function validateTutorDocumentContent(
  buffer: Buffer,
  declaredMimeType: string,
): { valid: boolean; reason?: string } {
  if (!ALLOWED_DOCUMENT_MIME_TYPES.includes(declaredMimeType as (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number])) {
    return { valid: false, reason: 'Unsupported document MIME type' };
  }
  if (buffer.length === 0 || buffer.length > MAX_DOCUMENT_BYTES) {
    return { valid: false, reason: `Document size must be between 1 byte and ${MAX_DOCUMENT_BYTES} bytes` };
  }

  if (declaredMimeType === 'application/pdf') {
    const isPdf = buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    return isPdf ? { valid: true } : { valid: false, reason: 'File content does not match PDF signature' };
  }
  if (declaredMimeType === 'image/jpeg') {
    const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    return isJpeg ? { valid: true } : { valid: false, reason: 'File content does not match JPEG signature' };
  }
  if (declaredMimeType === 'image/png') {
    const isPng =
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a;
    return isPng ? { valid: true } : { valid: false, reason: 'File content does not match PNG signature' };
  }
  if (declaredMimeType === 'image/webp') {
    const isWebp =
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    return isWebp ? { valid: true } : { valid: false, reason: 'File content does not match WEBP signature' };
  }

  return { valid: false, reason: 'Unsupported document format' };
}

@Injectable()
export class AdminTutorManagementService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AUTHORIZATION_REPOSITORY) private readonly authzRepo: IAuthorizationRepository,
  ) {}

  private async resolveTutorProfile(tutorIdOrUserId: string) {
    const profile = await this.prisma.tutorProfile.findFirst({
      where: {
        OR: [{ id: tutorIdOrUserId }, { userId: tutorIdOrUserId }],
        user: { deletedAt: null },
      },
      select: {
        id: true,
        userId: true,
        verificationStatus: true,
        professionalDisplayName: true,
      },
    });
    if (!profile) {
      throw new NotFoundException('Tutor profile not found');
    }
    return profile;
  }

  async getSummary() {
    const [byVerification, suspendedAccounts] = await Promise.all([
      this.prisma.tutorProfile.groupBy({
        by: ['verificationStatus'],
        where: { user: { deletedAt: null } },
        _count: { _all: true },
      }),
      this.prisma.user.count({
        where: {
          deletedAt: null,
          accountStatus: { in: ['SUSPENDED', 'LOCKED'] },
          userRoles: { some: { status: 'ACTIVE', role: { code: 'TUTOR' } } },
        },
      }),
    ]);

    const countStatus = (status: string) =>
      byVerification.find((g) => g.verificationStatus === status)?._count._all ?? 0;

    return {
      totalTutors: byVerification.reduce((sum, g) => sum + g._count._all, 0),
      pendingVerification:
        countStatus('SUBMITTED') + countStatus('UNDER_REVIEW') + countStatus('ADDITIONAL_INFORMATION_REQUIRED'),
      approvedTutors: countStatus('APPROVED'),
      rejectedApplications: countStatus('REJECTED'),
      suspendedTutors: Math.max(countStatus('SUSPENDED'), suspendedAccounts),
    };
  }

  async getPerformance(tutorIdOrUserId: string) {
    const profile = await this.resolveTutorProfile(tutorIdOrUserId);
    const now = new Date();

    const [
      classesByStatus,
      upcomingClasses,
      evaluationsCompleted,
      reviewStats,
      availabilityRulesCount,
      assignedCoursesCount,
    ] = await Promise.all([
      this.prisma.liveClass.groupBy({
        by: ['status'],
        where: { tutorId: profile.userId },
        _count: { _all: true },
      }),
      this.prisma.liveClass.count({
        where: { tutorId: profile.userId, status: 'SCHEDULED', endAt: { gt: now } },
      }),
      this.prisma.assignmentEvaluation.count({
        where: { evaluatorId: profile.userId, evaluationStatus: 'PUBLISHED' },
      }),
      this.prisma.tutorReview.aggregate({
        where: { tutorId: profile.id, reviewStatus: 'PUBLISHED' },
        _avg: { overallRating: true },
        _count: { _all: true },
      }),
      this.prisma.tutorAvailabilityRule.count({
        where: { tutorId: profile.id, ruleStatus: 'ACTIVE' },
      }),
      this.prisma.courseVersion.count({
        where: {
          status: 'PUBLISHED',
          course: { status: 'PUBLISHED' },
          modules: { some: {} },
        },
      }).catch(() => 0),
    ]);

    const classCount = (s: string) => classesByStatus.find((g) => g.status === s)?._count._all ?? 0;
    const completedClasses = classCount('COMPLETED');
    const cancelledClasses = classCount('CANCELLED');
    const totalClasses = classesByStatus.reduce((sum, g) => sum + g._count._all, 0);

    return {
      tutorId: profile.id,
      userId: profile.userId,
      classes: {
        conducted: completedClasses,
        upcoming: upcomingClasses,
        completed: completedClasses,
        cancelled: cancelledClasses,
        total: totalClasses,
      },
      evaluationsCompleted,
      reviews: {
        averageRating: reviewStats._avg?.overallRating ? Number(reviewStats._avg.overallRating) : null,
        reviewCount:
          typeof reviewStats._count === 'number' ? reviewStats._count : reviewStats._count?._all ?? 0,
      },
      availabilityRulesCount,
      publishedPlatformCoursesRef: assignedCoursesCount,
    };
  }

  async reopenApplication(reviewerUserId: string, tutorIdOrUserId: string, dto: AdminTutorDecisionDto) {
    const profile = await this.resolveTutorProfile(tutorIdOrUserId);
    if (profile.userId === reviewerUserId) {
      throw new ForbiddenException('Tutors cannot review their own application');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.tutorProfile.updateMany({
        where: {
          id: profile.id,
          verificationStatus: { in: ['REJECTED', 'SUSPENDED'] },
        },
        data: { verificationStatus: 'UNDER_REVIEW' },
      });

      if (result.count === 0) {
        throw new ConflictException(
          `Cannot reopen application from status ${profile.verificationStatus}. Only REJECTED or SUSPENDED applications can be reopened.`,
        );
      }

      await tx.tutorVerificationReview.create({
        data: {
          tutorId: profile.id,
          reviewerUserId,
          reviewStatus: 'UNDER_REVIEW',
          reviewNotes: dto.reviewNotes?.trim() || 'Application reopened for review',
          additionalInformationRequested: null,
        },
      });

      return { tutorId: profile.id, verificationStatus: 'UNDER_REVIEW' };
    });

    await this.authzRepo.recordAuditLog({
      actorUserId: reviewerUserId,
      targetUserId: profile.userId,
      action: 'TUTOR_APPLICATION_REOPENED',
      resourceType: 'TUTOR_PROFILE',
      resourceId: profile.id,
      oldValue: { verificationStatus: profile.verificationStatus },
      newValue: { verificationStatus: 'UNDER_REVIEW', reason: dto.reviewNotes ?? null },
    });

    return updated;
  }

  async reviewDocument(
    reviewerUserId: string,
    tutorIdOrUserId: string,
    docId: string,
    dto: ReviewTutorDocumentDto,
  ) {
    const profile = await this.resolveTutorProfile(tutorIdOrUserId);
    if (profile.userId === reviewerUserId) {
      throw new ForbiddenException('Tutors cannot verify their own documents');
    }

    if (
      (dto.decision === 'REJECTED' || dto.decision === 'REPLACEMENT_REQUESTED') &&
      !dto.reason?.trim()
    ) {
      throw new BadRequestException('A reason is required when rejecting or requesting replacement of a document');
    }

    const doc = await this.prisma.tutorDocument.findUnique({ where: { id: docId } });
    if (!doc || doc.tutorId !== profile.id) {
      throw new NotFoundException('Tutor document not found');
    }

    const now = new Date();
    const updated = await this.prisma.tutorDocument.update({
      where: { id: doc.id },
      data: {
        verificationStatus: dto.decision,
        reviewedBy: reviewerUserId,
        reviewedAt: now,
        rejectionReason: dto.decision === 'APPROVED' ? null : dto.reason?.trim() ?? null,
      },
      select: {
        id: true,
        tutorId: true,
        documentType: true,
        documentName: true,
        verificationStatus: true,
        reviewedAt: true,
        rejectionReason: true,
      },
    });

    await this.authzRepo.recordAuditLog({
      actorUserId: reviewerUserId,
      targetUserId: profile.userId,
      action: 'TUTOR_DOCUMENT_REVIEWED',
      resourceType: 'TUTOR_DOCUMENT',
      resourceId: doc.id,
      oldValue: { verificationStatus: doc.verificationStatus },
      newValue: { verificationStatus: dto.decision, reason: dto.reason?.trim() ?? null },
    });

    return updated;
  }

  async getDocumentAccess(reviewerUserId: string, tutorIdOrUserId: string, docId: string) {
    const profile = await this.resolveTutorProfile(tutorIdOrUserId);
    const doc = await this.prisma.tutorDocument.findUnique({ where: { id: docId } });
    if (!doc || doc.tutorId !== profile.id) {
      throw new NotFoundException('Tutor document not found');
    }

    if (
      doc.mimeType &&
      !ALLOWED_DOCUMENT_MIME_TYPES.includes(doc.mimeType as (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number])
    ) {
      throw new BadRequestException('Document MIME type is not permitted for preview');
    }
    if (doc.fileSize && doc.fileSize > MAX_DOCUMENT_BYTES) {
      throw new BadRequestException('Document exceeds maximum permitted size');
    }

    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    await this.authzRepo.recordAuditLog({
      actorUserId: reviewerUserId,
      targetUserId: profile.userId,
      action: 'TUTOR_DOCUMENT_ACCESSED',
      resourceType: 'TUTOR_DOCUMENT',
      resourceId: doc.id,
      oldValue: null,
      newValue: { documentName: doc.documentName },
    });

    return {
      documentId: doc.id,
      documentName: doc.documentName,
      documentType: doc.documentType,
      mimeType: doc.mimeType,
      fileSize: doc.fileSize,
      storageReference: doc.storageReference,
      accessMode: 'PRIVATE_SIGNED',
      expiresAt: expiresAt.toISOString(),
    };
  }
}
