import { randomUUID } from 'crypto';
import {
  ITutorsRepository,
  TutorApplicationListRow,
  TutorCategoryRecord,
  TutorDocumentRecord,
  TutorExperienceRecord,
  TutorLanguageRecord,
  TutorProfileRecord,
  TutorQualificationRecord,
  TutorSubjectExpertiseRecord,
  TutorVerificationReviewRecord,
  TutorVerificationStatus,
} from '../interfaces/tutors.interfaces';

export class InMemoryTutorsRepository implements ITutorsRepository {
  private readonly profiles = new Map<string, TutorProfileRecord>();
  private readonly categories: TutorCategoryRecord[] = [
    { id: randomUUID(), categoryCode: 'SCHOOL_TEACHER', categoryName: 'School Teacher', description: null, isActive: true },
    { id: randomUUID(), categoryCode: 'VETERINARY_EXPERT', categoryName: 'Veterinary Expert', description: null, isActive: true },
    { id: randomUUID(), categoryCode: 'DAIRY_EXPERT', categoryName: 'Dairy Expert', description: null, isActive: true },
    { id: randomUUID(), categoryCode: 'SUBJECT_EXPERT', categoryName: 'Subject Expert', description: null, isActive: true },
  ];
  private readonly tutorCategoryMap = new Map<string, TutorCategoryRecord[]>();
  private readonly qualifications = new Map<string, TutorQualificationRecord>();
  private readonly experiences = new Map<string, TutorExperienceRecord>();
  private readonly expertise = new Map<string, TutorSubjectExpertiseRecord>();
  private readonly languages = new Map<string, TutorLanguageRecord[]>();
  private readonly documents = new Map<string, TutorDocumentRecord>();
  private readonly reviews: TutorVerificationReviewRecord[] = [];

  async findProfileByUserId(userId: string): Promise<TutorProfileRecord | null> {
    return Array.from(this.profiles.values()).find((p) => p.userId === userId) ?? null;
  }

  async findProfileById(tutorId: string): Promise<TutorProfileRecord | null> {
    return this.profiles.get(tutorId) ?? null;
  }

  async upsertProfile(
    userId: string,
    data: Partial<Omit<TutorProfileRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorProfileRecord> {
    const existing = await this.findProfileByUserId(userId);
    const now = new Date();
    const record: TutorProfileRecord = {
      id: existing?.id ?? randomUUID(),
      userId,
      professionalBio: data.professionalBio ?? existing?.professionalBio ?? null,
      experienceYears: data.experienceYears ?? existing?.experienceYears ?? 0,
      verificationStatus: data.verificationStatus ?? existing?.verificationStatus ?? 'DRAFT',
      profileStatus: data.profileStatus ?? existing?.profileStatus ?? 'DRAFT',
      professionalDisplayName:
        data.professionalDisplayName ?? existing?.professionalDisplayName ?? null,
      headline: data.headline ?? existing?.headline ?? null,
      countryId: data.countryId ?? existing?.countryId ?? null,
      city: data.city ?? existing?.city ?? null,
      timezone: data.timezone ?? existing?.timezone ?? null,
      currentDesignation: data.currentDesignation ?? existing?.currentDesignation ?? null,
      organisationName: data.organisationName ?? existing?.organisationName ?? null,
      profilePhotoReference: data.profilePhotoReference ?? existing?.profilePhotoReference ?? null,
      profileCompletionPercentage:
        data.profileCompletionPercentage ?? existing?.profileCompletionPercentage ?? 0,
      onboardingStatus: data.onboardingStatus ?? existing?.onboardingStatus ?? 'IN_PROGRESS',
      submittedAt: data.submittedAt ?? existing?.submittedAt ?? null,
      verifiedAt: data.verifiedAt ?? existing?.verifiedAt ?? null,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.profiles.set(record.id, record);
    return record;
  }

  async getVerificationSnapshot(userId: string) {
    const profile = await this.findProfileByUserId(userId);
    if (!profile) return null;
    const s = await this.getProfileSections(profile.id);
    return {
      profile,
      counts: { categories: s.categories.length, qualifications: s.qualifications.length, experiences: s.experiences.length, expertise: s.expertise.length, languages: s.languages.length, documents: s.documents.length },
    };
  }

  async findLatestVerificationReview(tutorId: string): Promise<TutorVerificationReviewRecord | null> {
    const own = this.reviews.filter((r) => r.tutorId === tutorId);
    return own.sort((a, b) => b.reviewedAt.getTime() - a.reviewedAt.getTime())[0] ?? null;
  }

  async transitionVerification(
    userId: string,
    from: readonly TutorVerificationStatus[],
    data: Partial<Omit<TutorProfileRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorProfileRecord | null> {
    const existing = await this.findProfileByUserId(userId);
    if (!existing || !from.includes(existing.verificationStatus)) return null;
    return this.upsertProfile(userId, data);
  }

  async listApplicationsPage(filter: {
    verificationStatus?: TutorVerificationStatus;
    search?: string;
    limit: number;
    offset: number;
  }): Promise<{ rows: TutorApplicationListRow[]; total: number }> {
    const search = filter.search?.toLowerCase();
    const matching = Array.from(this.profiles.values())
      .filter((p) => !filter.verificationStatus || p.verificationStatus === filter.verificationStatus)
      .filter((p) => !search || (p.professionalDisplayName ?? '').toLowerCase().includes(search))
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || a.id.localeCompare(b.id));
    const rows = await Promise.all(
      matching.slice(filter.offset, filter.offset + filter.limit).map(async (p) => {
        const s = await this.getProfileSections(p.id);
        return {
          id: p.id,
          userId: p.userId,
          professionalDisplayName: p.professionalDisplayName,
          headline: p.headline,
          verificationStatus: p.verificationStatus,
          submittedAt: p.submittedAt,
          updatedAt: p.updatedAt,
          tutorEmail: null,
          counts: { categories: s.categories.length, qualifications: s.qualifications.length, experiences: s.experiences.length, expertise: s.expertise.length, languages: s.languages.length, documents: s.documents.length },
        };
      }),
    );
    return { rows, total: matching.length };
  }

  async countApplicationsByStatus(): Promise<Partial<Record<TutorVerificationStatus, number>>> {
    const counts: Partial<Record<TutorVerificationStatus, number>> = {};
    for (const p of this.profiles.values()) counts[p.verificationStatus] = (counts[p.verificationStatus] ?? 0) + 1;
    return counts;
  }

  async decideVerification(input: {
    tutorId: string;
    from: readonly TutorVerificationStatus[];
    data: Partial<Omit<TutorProfileRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>;
    review: Omit<TutorVerificationReviewRecord, 'id' | 'tutorId' | 'reviewedAt' | 'createdAt'>;
  }): Promise<TutorProfileRecord | null> {
    // No await between the check and the writes: like the real conditional UPDATE in one transaction, two callers
    // cannot both pass the check.
    const existing = this.profiles.get(input.tutorId);
    if (!existing || !input.from.includes(existing.verificationStatus)) return null;
    const now = new Date();
    const updated: TutorProfileRecord = { ...existing, ...input.data, updatedAt: now };
    this.profiles.set(updated.id, updated);
    this.reviews.push({ ...input.review, id: randomUUID(), tutorId: input.tutorId, reviewedAt: now, createdAt: now });
    return updated;
  }

  async listCategories(): Promise<TutorCategoryRecord[]> {
    return this.categories;
  }

  async setTutorCategories(
    tutorId: string,
    categoryCodes: string[],
  ): Promise<TutorCategoryRecord[]> {
    const matched = this.categories.filter((c) => categoryCodes.includes(c.categoryCode));
    this.tutorCategoryMap.set(tutorId, matched);
    return matched;
  }

  async getProfileSections(tutorId: string) {
    return {
      categories: await this.getTutorCategories(tutorId),
      qualifications: await this.listQualifications(tutorId),
      experiences: await this.listExperiences(tutorId),
      expertise: await this.listExpertise(tutorId),
      languages: await this.listLanguages(tutorId),
      documents: await this.listDocuments(tutorId),
    };
  }

  async getTutorCategories(tutorId: string): Promise<TutorCategoryRecord[]> {
    return this.tutorCategoryMap.get(tutorId) ?? [];
  }

  async listQualifications(tutorId: string): Promise<TutorQualificationRecord[]> {
    return Array.from(this.qualifications.values()).filter((q) => q.tutorId === tutorId);
  }

  async findQualificationById(id: string): Promise<TutorQualificationRecord | null> {
    return this.qualifications.get(id) ?? null;
  }

  async createQualification(
    data: Omit<TutorQualificationRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorQualificationRecord> {
    const now = new Date();
    const record: TutorQualificationRecord = { ...data, id: randomUUID(), createdAt: now, updatedAt: now };
    this.qualifications.set(record.id, record);
    return record;
  }

  async updateQualification(
    id: string,
    data: Partial<Omit<TutorQualificationRecord, 'id' | 'tutorId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorQualificationRecord> {
    const existing = this.qualifications.get(id)!;
    const updated: TutorQualificationRecord = { ...existing, ...data, updatedAt: new Date() };
    this.qualifications.set(id, updated);
    return updated;
  }

  async deleteQualification(id: string): Promise<void> {
    this.qualifications.delete(id);
  }

  async listExperiences(tutorId: string): Promise<TutorExperienceRecord[]> {
    return Array.from(this.experiences.values()).filter((e) => e.tutorId === tutorId);
  }

  async deleteExperience(id: string): Promise<void> {
    this.experiences.delete(id);
  }

  async findExperienceById(id: string): Promise<TutorExperienceRecord | null> {
    return this.experiences.get(id) ?? null;
  }

  async createExperience(
    data: Omit<TutorExperienceRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorExperienceRecord> {
    const now = new Date();
    const record: TutorExperienceRecord = { ...data, id: randomUUID(), createdAt: now, updatedAt: now };
    this.experiences.set(record.id, record);
    return record;
  }

  async updateExperience(
    id: string,
    data: Partial<Omit<TutorExperienceRecord, 'id' | 'tutorId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorExperienceRecord> {
    const existing = this.experiences.get(id)!;
    const updated: TutorExperienceRecord = { ...existing, ...data, updatedAt: new Date() };
    this.experiences.set(id, updated);
    return updated;
  }

  async listExpertise(tutorId: string): Promise<TutorSubjectExpertiseRecord[]> {
    return Array.from(this.expertise.values()).filter((e) => e.tutorId === tutorId);
  }

  async findExpertiseById(id: string): Promise<TutorSubjectExpertiseRecord | null> {
    return this.expertise.get(id) ?? null;
  }

  async createExpertise(
    data: Omit<TutorSubjectExpertiseRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorSubjectExpertiseRecord> {
    const now = new Date();
    const record: TutorSubjectExpertiseRecord = { ...data, id: randomUUID(), createdAt: now, updatedAt: now };
    this.expertise.set(record.id, record);
    return record;
  }

  async updateExpertise(
    id: string,
    data: { expertiseDescription?: string | null; experienceYears?: number },
  ): Promise<TutorSubjectExpertiseRecord> {
    const row = this.expertise.get(id);
    if (!row) throw new Error('Expertise not found');
    const next = { ...row, ...data, updatedAt: new Date() };
    this.expertise.set(id, next);
    return next;
  }

  async deleteExpertise(id: string): Promise<void> {
    this.expertise.delete(id);
  }

  async listLanguages(tutorId: string): Promise<TutorLanguageRecord[]> {
    return this.languages.get(tutorId) ?? [];
  }

  async replaceLanguages(
    tutorId: string,
    items: Array<{ languageCode: string; proficiencyLevel: string; isPrimary: boolean }>,
  ): Promise<TutorLanguageRecord[]> {
    const now = new Date();
    const records: TutorLanguageRecord[] = items.map((i) => ({
      id: randomUUID(),
      tutorId,
      languageCode: i.languageCode,
      proficiencyLevel: i.proficiencyLevel,
      isPrimary: i.isPrimary,
      createdAt: now,
    }));
    this.languages.set(tutorId, records);
    return records;
  }

  async listDocuments(tutorId: string): Promise<TutorDocumentRecord[]> {
    return Array.from(this.documents.values()).filter((d) => d.tutorId === tutorId);
  }

  async createDocument(
    data: Omit<TutorDocumentRecord, 'id' | 'uploadedAt' | 'createdAt'>,
  ): Promise<TutorDocumentRecord> {
    const now = new Date();
    const record: TutorDocumentRecord = { ...data, id: randomUUID(), uploadedAt: now, createdAt: now };
    this.documents.set(record.id, record);
    return record;
  }

  async listVerificationReviews(tutorId: string): Promise<TutorVerificationReviewRecord[]> {
    return this.reviews
      .filter((r) => r.tutorId === tutorId)
      .sort((a, b) => b.reviewedAt.getTime() - a.reviewedAt.getTime());
  }

  async createVerificationReview(
    data: Omit<TutorVerificationReviewRecord, 'id' | 'reviewedAt' | 'createdAt'>,
  ): Promise<TutorVerificationReviewRecord> {
    const now = new Date();
    const record: TutorVerificationReviewRecord = {
      ...data,
      id: randomUUID(),
      reviewedAt: now,
      createdAt: now,
    };
    this.reviews.push(record);
    return record;
  }
}
