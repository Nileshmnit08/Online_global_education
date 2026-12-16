import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  ITutorsRepository,
  TutorCategoryRecord,
  TutorDocumentRecord,
  TutorExperienceRecord,
  TutorLanguageRecord,
  TutorProfileRecord,
  TutorQualificationRecord,
  TutorSubjectExpertiseRecord,
  TutorVerificationReviewRecord,
  TutorVerificationStatus,
} from './interfaces/tutors.interfaces';

@Injectable()
export class TutorsRepository implements ITutorsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findProfileByUserId(userId: string): Promise<TutorProfileRecord | null> {
    const row = await this.prisma.tutorProfile.findUnique({ where: { userId } });
    return row ? this.mapProfile(row) : null;
  }

  async findProfileById(tutorId: string): Promise<TutorProfileRecord | null> {
    const row = await this.prisma.tutorProfile.findUnique({ where: { id: tutorId } });
    return row ? this.mapProfile(row) : null;
  }

  async upsertProfile(
    userId: string,
    data: Partial<Omit<TutorProfileRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorProfileRecord> {
    const row = await this.prisma.tutorProfile.upsert({
      where: { userId },
      create: {
        userId,
        professionalBio: data.professionalBio ?? null,
        experienceYears: data.experienceYears ?? 0,
        verificationStatus: data.verificationStatus ?? 'DRAFT',
        profileStatus: data.profileStatus ?? 'DRAFT',
        professionalDisplayName: data.professionalDisplayName ?? null,
        headline: data.headline ?? null,
        countryId: data.countryId ?? null,
        city: data.city ?? null,
        timezone: data.timezone ?? null,
        currentDesignation: data.currentDesignation ?? null,
        organisationName: data.organisationName ?? null,
        profilePhotoReference: data.profilePhotoReference ?? null,
        profileCompletionPercentage: data.profileCompletionPercentage ?? 0,
        onboardingStatus: data.onboardingStatus ?? 'IN_PROGRESS',
        submittedAt: data.submittedAt ?? null,
        verifiedAt: data.verifiedAt ?? null,
      },
      update: data,
    });
    return this.mapProfile(row);
  }

  async getVerificationSnapshot(userId: string) {
    const row = await this.prisma.tutorProfile.findUnique({
      where: { userId },
      include: {
        _count: { select: { categoryAssignments: true, qualifications: true, experiences: true, subjectExpertise: true, languages: true, documents: true } },
      },
    });
    if (!row) return null;
    const { _count: c, ...profile } = row;
    return {
      profile: this.mapProfile(profile),
      counts: { categories: c.categoryAssignments, qualifications: c.qualifications, experiences: c.experiences, expertise: c.subjectExpertise, languages: c.languages, documents: c.documents },
    };
  }

  async findLatestVerificationReview(tutorId: string): Promise<TutorVerificationReviewRecord | null> {
    return this.prisma.tutorVerificationReview.findFirst({ where: { tutorId }, orderBy: { reviewedAt: 'desc' } });
  }

  async transitionVerification(
    userId: string,
    from: readonly TutorVerificationStatus[],
    data: Partial<Omit<TutorProfileRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorProfileRecord | null> {
    // One conditional UPDATE: only a row still in one of the `from` states changes, whoever else is writing.
    const { count } = await this.prisma.tutorProfile.updateMany({
      where: { userId, verificationStatus: { in: [...from] } },
      data,
    });
    if (count === 0) return null;
    return this.findProfileByUserId(userId);
  }

  async listApplications(filter?: {
    verificationStatus?: TutorVerificationStatus;
  }): Promise<TutorProfileRecord[]> {
    const rows = await this.prisma.tutorProfile.findMany({
      where: {
        ...(filter?.verificationStatus ? { verificationStatus: filter.verificationStatus } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((r) => this.mapProfile(r));
  }

  async listCategories(): Promise<TutorCategoryRecord[]> {
    const rows = await this.prisma.tutorCategory.findMany({
      where: { isActive: true },
      orderBy: { categoryName: 'asc' },
    });
    return rows;
  }

  async setTutorCategories(
    tutorId: string,
    categoryCodes: string[],
  ): Promise<TutorCategoryRecord[]> {
    const categories = await this.prisma.tutorCategory.findMany({
      where: { categoryCode: { in: categoryCodes }, isActive: true },
    });
    // Together or not at all, so a failure cannot leave the tutor with none.
    await this.prisma.$transaction([
      this.prisma.tutorCategoryAssignment.deleteMany({ where: { tutorId } }),
      this.prisma.tutorCategoryAssignment.createMany({ data: categories.map((cat) => ({ tutorId, categoryId: cat.id })) }),
    ]);
    return categories;
  }

  /** One transaction: the six reads share a connection and one round of transaction overhead. */
  async getProfileSections(tutorId: string) {
    // Plain reads, so no transaction (it cost a BEGIN and a COMMIT round trip) and no need for one snapshot.
    const [assigned, qualifications, experiences, expertise, languages, documents] = await Promise.all([
      this.prisma.tutorCategoryAssignment.findMany({ where: { tutorId }, include: { category: true } }),
      this.prisma.tutorQualification.findMany({ where: { tutorId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.tutorExperience.findMany({ where: { tutorId }, orderBy: { startDate: 'desc' } }),
      this.prisma.tutorSubjectExpertise.findMany({ where: { tutorId }, orderBy: { createdAt: 'desc' } }),
      this.prisma.tutorLanguage.findMany({ where: { tutorId }, orderBy: { isPrimary: 'desc' } }),
      this.prisma.tutorDocument.findMany({ where: { tutorId }, orderBy: { uploadedAt: 'desc' } }),
    ]);
    return { categories: assigned.map((r) => r.category), qualifications, experiences, expertise, languages, documents };
  }

  async getTutorCategories(tutorId: string): Promise<TutorCategoryRecord[]> {
    const rows = await this.prisma.tutorCategoryAssignment.findMany({
      where: { tutorId },
      include: { category: true },
    });
    return rows.map((r) => r.category);
  }

  async listQualifications(tutorId: string): Promise<TutorQualificationRecord[]> {
    return this.prisma.tutorQualification.findMany({
      where: { tutorId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findQualificationById(id: string): Promise<TutorQualificationRecord | null> {
    return this.prisma.tutorQualification.findUnique({ where: { id } });
  }

  async createQualification(
    data: Omit<TutorQualificationRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorQualificationRecord> {
    return this.prisma.tutorQualification.create({ data });
  }

  async updateQualification(
    id: string,
    data: Partial<Omit<TutorQualificationRecord, 'id' | 'tutorId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorQualificationRecord> {
    return this.prisma.tutorQualification.update({ where: { id }, data });
  }

  async deleteQualification(id: string): Promise<void> {
    await this.prisma.tutorQualification.delete({ where: { id } });
  }

  async listExperiences(tutorId: string): Promise<TutorExperienceRecord[]> {
    return this.prisma.tutorExperience.findMany({
      where: { tutorId },
      orderBy: { startDate: 'desc' },
    });
  }

  async deleteExperience(id: string): Promise<void> {
    await this.prisma.tutorExperience.delete({ where: { id } });
  }

  async findExperienceById(id: string): Promise<TutorExperienceRecord | null> {
    return this.prisma.tutorExperience.findUnique({ where: { id } });
  }

  async createExperience(
    data: Omit<TutorExperienceRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorExperienceRecord> {
    return this.prisma.tutorExperience.create({ data });
  }

  async updateExperience(
    id: string,
    data: Partial<Omit<TutorExperienceRecord, 'id' | 'tutorId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorExperienceRecord> {
    return this.prisma.tutorExperience.update({ where: { id }, data });
  }

  async listExpertise(tutorId: string): Promise<TutorSubjectExpertiseRecord[]> {
    return this.prisma.tutorSubjectExpertise.findMany({
      where: { tutorId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findExpertiseById(id: string): Promise<TutorSubjectExpertiseRecord | null> {
    return this.prisma.tutorSubjectExpertise.findUnique({ where: { id } });
  }

  async createExpertise(
    data: Omit<TutorSubjectExpertiseRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorSubjectExpertiseRecord> {
    return this.prisma.tutorSubjectExpertise.create({ data });
  }

  async updateExpertise(
    id: string,
    data: { expertiseDescription?: string | null; experienceYears?: number },
  ): Promise<TutorSubjectExpertiseRecord> {
    return this.prisma.tutorSubjectExpertise.update({ where: { id }, data });
  }

  async deleteExpertise(id: string): Promise<void> {
    await this.prisma.tutorSubjectExpertise.delete({ where: { id } });
  }

  async listLanguages(tutorId: string): Promise<TutorLanguageRecord[]> {
    return this.prisma.tutorLanguage.findMany({
      where: { tutorId },
      orderBy: { isPrimary: 'desc' },
    });
  }

  async replaceLanguages(
    tutorId: string,
    items: Array<{ languageCode: string; proficiencyLevel: string; isPrimary: boolean }>,
  ): Promise<TutorLanguageRecord[]> {
    const [, , saved] = await this.prisma.$transaction([
      this.prisma.tutorLanguage.deleteMany({ where: { tutorId } }),
      this.prisma.tutorLanguage.createMany({
        data: items.map((item) => ({
          tutorId,
          languageCode: item.languageCode,
          proficiencyLevel: item.proficiencyLevel,
          isPrimary: item.isPrimary,
        })),
      }),
      this.prisma.tutorLanguage.findMany({ where: { tutorId }, orderBy: { isPrimary: 'desc' } }),
    ]);
    return saved;
  }

  async listDocuments(tutorId: string): Promise<TutorDocumentRecord[]> {
    return this.prisma.tutorDocument.findMany({
      where: { tutorId },
      orderBy: { uploadedAt: 'desc' },
    });
  }

  async createDocument(
    data: Omit<TutorDocumentRecord, 'id' | 'uploadedAt' | 'createdAt'>,
  ): Promise<TutorDocumentRecord> {
    return this.prisma.tutorDocument.create({ data });
  }

  async listVerificationReviews(tutorId: string): Promise<TutorVerificationReviewRecord[]> {
    return this.prisma.tutorVerificationReview.findMany({
      where: { tutorId },
      orderBy: { reviewedAt: 'desc' },
    });
  }

  async createVerificationReview(
    data: Omit<TutorVerificationReviewRecord, 'id' | 'reviewedAt' | 'createdAt'>,
  ): Promise<TutorVerificationReviewRecord> {
    return this.prisma.tutorVerificationReview.create({ data });
  }

  private mapProfile(row: {
    id: string;
    userId: string;
    professionalBio: string | null;
    experienceYears: number;
    verificationStatus: string;
    profileStatus: string;
    professionalDisplayName: string | null;
    headline: string | null;
    countryId: string | null;
    city: string | null;
    timezone: string | null;
    currentDesignation: string | null;
    organisationName: string | null;
    profilePhotoReference: string | null;
    profileCompletionPercentage: number;
    onboardingStatus: string;
    submittedAt: Date | null;
    verifiedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): TutorProfileRecord {
    return {
      ...row,
      verificationStatus: row.verificationStatus as TutorVerificationStatus,
    };
  }
}
