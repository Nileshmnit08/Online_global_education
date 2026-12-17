import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  AUTHORIZATION_REPOSITORY,
  IAuthorizationRepository,
} from '../authorization/interfaces/authorization.interfaces';
import { AdminTutorDecisionDto, ReviewTutorDocumentDto } from './dto/tutors.dto';
import { toTutorPerformance, tutorPerformanceSql } from './tutor-performance.sql';

/**
 * The Tutors page figures from tutor-profile counts per verification status and the number of tutor accounts that are
 * suspended or locked. A tutor can be suspended in either place, so the larger of the two counts is shown.
 */
export function tutorSummary(byStatus: Record<string, number>, suspendedAccounts: number) {
  const count = (status: string) => byStatus[status] ?? 0;
  return {
    totalTutors: Object.values(byStatus).reduce((sum, n) => sum + n, 0),
    pendingVerification: count('SUBMITTED') + count('UNDER_REVIEW') + count('ADDITIONAL_INFORMATION_REQUIRED'),
    approvedTutors: count('APPROVED'),
    rejectedApplications: count('REJECTED'),
    suspendedTutors: Math.max(count('SUSPENDED'), suspendedAccounts),
  };
}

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

  /** Tutor counts for the admin Tutors page, in one statement. */
  async getSummary() {
    const [row] = await this.prisma.$queryRaw<{ by_status: Record<string, number>; suspended_accounts: number }[]>(Prisma.sql`
      select
        (select coalesce(json_object_agg(g.status, g.n), '{}'::json)
           from (select tp.verification_status as status, count(*)::int as n
                   from tutor_profiles tp join users u on u.id = tp.user_id
                  where u.deleted_at is null
                  group by tp.verification_status) g) as by_status,
        (select count(*)::int from users u
          where u.deleted_at is null and u.account_status in ('SUSPENDED', 'LOCKED')
            and exists (select 1 from user_roles ur join roles r on r.id = ur.role_id
                         where ur.user_id = u.id and ur.status = 'ACTIVE' and r.code = 'TUTOR')) as suspended_accounts`);
    return tutorSummary(row.by_status, row.suspended_accounts);
  }

  /**
   * A tutor's teaching counts, by tutor profile id or user id, in one statement. A profile of a deleted user is not found.
   */
  async getPerformance(tutorIdOrUserId: string) {
    const [row] = await this.prisma.$queryRaw<{ tutor_id: string; user_id: string; performance: Parameters<typeof toTutorPerformance>[0] }[]>(Prisma.sql`
      select tp.id::text as tutor_id, tp.user_id::text as user_id,
             ${tutorPerformanceSql(Prisma.sql`tp.id`, Prisma.sql`tp.user_id`)} as performance
        from tutor_profiles tp join users u on u.id = tp.user_id
       where (tp.id = ${tutorIdOrUserId}::uuid or tp.user_id = ${tutorIdOrUserId}::uuid) and u.deleted_at is null
       limit 1`);
    if (!row) throw new NotFoundException('Tutor profile not found');
    return { tutorId: row.tutor_id, userId: row.user_id, ...toTutorPerformance(row.performance) };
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
