export const TUTORS_REPOSITORY = Symbol('TUTORS_REPOSITORY');

export const TUTOR_VERIFICATION_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'ADDITIONAL_INFORMATION_REQUIRED',
  'APPROVED',
  'REJECTED',
  'SUSPENDED',
] as const;

export type TutorVerificationStatus = (typeof TUTOR_VERIFICATION_STATUSES)[number];

export const ALLOWED_TUTOR_DOC_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const MAX_TUTOR_DOC_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
/** A tutor's list of verification documents is bounded, so no list the page or an admin reads can grow without limit. */
export const MAX_TUTOR_DOCUMENTS = 20;

/** The states a profile can be submitted (or resubmitted) from. */
export const TUTOR_SUBMITTABLE_STATUSES: readonly TutorVerificationStatus[] = [
  'DRAFT',
  'ADDITIONAL_INFORMATION_REQUIRED',
  'REJECTED',
];
/** The states in which a submission is waiting for a reviewer: submitting again changes nothing. */
export const TUTOR_PENDING_STATUSES: readonly TutorVerificationStatus[] = ['SUBMITTED', 'UNDER_REVIEW'];

export interface TutorProfileRecord {
  id: string;
  userId: string;
  professionalBio: string | null;
  experienceYears: number;
  verificationStatus: TutorVerificationStatus;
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
}

export interface TutorCategoryRecord {
  id: string;
  categoryCode: string;
  categoryName: string;
  description: string | null;
  isActive: boolean;
}

export interface TutorQualificationRecord {
  id: string;
  tutorId: string;
  qualificationName: string;
  institutionName: string;
  specialisation: string | null;
  countryId: string | null;
  completionYear: number | null;
  verificationStatus: string;
  documentReference: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorExperienceRecord {
  id: string;
  tutorId: string;
  organisationName: string;
  designation: string;
  startDate: Date;
  endDate: Date | null;
  currentlyWorking: boolean;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorSubjectExpertiseRecord {
  id: string;
  tutorId: string;
  educationPathwayId: string;
  subjectId: string;
  courseId: string | null;
  educationLevelId: string | null;
  expertiseDescription: string | null;
  experienceYears: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorLanguageRecord {
  id: string;
  tutorId: string;
  languageCode: string;
  proficiencyLevel: string;
  isPrimary: boolean;
  createdAt: Date;
}

export interface TutorDocumentRecord {
  id: string;
  tutorId: string;
  documentType: string;
  documentName: string;
  storageReference: string;
  mimeType: string | null;
  fileSize: number | null;
  verificationStatus: string;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  rejectionReason: string | null;
  uploadedAt: Date;
  createdAt: Date;
}

export interface TutorVerificationReviewRecord {
  id: string;
  tutorId: string;
  reviewerUserId: string;
  reviewStatus: string;
  reviewNotes: string | null;
  additionalInformationRequested: string | null;
  reviewedAt: Date;
  createdAt: Date;
}

/** What the admin review list shows for one application: no biography, documents or other profile detail. */
export interface TutorApplicationListRow {
  id: string;
  userId: string;
  professionalDisplayName: string | null;
  headline: string | null;
  verificationStatus: TutorVerificationStatus;
  submittedAt: Date | null;
  updatedAt: Date;
  tutorEmail: string | null;
  counts: TutorSectionCounts;
}

/** How many rows of each section a tutor has: all the completeness rule needs, without reading the rows. */
export interface TutorSectionCounts {
  categories: number;
  qualifications: number;
  experiences: number;
  expertise: number;
  languages: number;
  documents: number;
}

export interface ITutorsRepository {
  /** The profile and its section counts, in one statement. Null when the user has no tutor profile yet. */
  getVerificationSnapshot(
    userId: string,
  ): Promise<{ profile: TutorProfileRecord; counts: TutorSectionCounts } | null>;
  /** The most recent decision only, so the status never reads the whole review history. */
  findLatestVerificationReview(tutorId: string): Promise<TutorVerificationReviewRecord | null>;
  findProfileByUserId(userId: string): Promise<TutorProfileRecord | null>;
  findProfileById(tutorId: string): Promise<TutorProfileRecord | null>;
  upsertProfile(
    userId: string,
    data: Partial<Omit<TutorProfileRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorProfileRecord>;
  /**
   * Changes the profile only if its verification status is one of `from` at the moment of the write, in one
   * statement, so two submissions racing each other cannot both succeed. Returns null when it was not applied.
   */
  transitionVerification(
    userId: string,
    from: readonly TutorVerificationStatus[],
    data: Partial<Omit<TutorProfileRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorProfileRecord | null>;
  /**
   * One page of verification applications, newest activity first, with only the columns the review list needs and
   * each tutor's section counts (so completeness is worked out at read time, never from a stored figure).
   */
  listApplicationsPage(filter: {
    verificationStatus?: TutorVerificationStatus;
    search?: string;
    limit: number;
    offset: number;
  }): Promise<{ rows: TutorApplicationListRow[]; total: number }>;
  /** Applications per verification status, whatever the filter; the numbers behind the tab badges. */
  countApplicationsByStatus(): Promise<Partial<Record<TutorVerificationStatus, number>>>;
  /**
   * An administrator's decision: changes the status only while it is one of `from`, and writes the review row in the
   * same transaction, so a decision is never recorded without its audit row (or the other way round). Null when the
   * application was no longer in a `from` state, for example because another reviewer decided first.
   */
  decideVerification(input: {
    tutorId: string;
    from: readonly TutorVerificationStatus[];
    data: Partial<Omit<TutorProfileRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>;
    review: Omit<TutorVerificationReviewRecord, 'id' | 'tutorId' | 'reviewedAt' | 'createdAt'>;
  }): Promise<TutorProfileRecord | null>;

  listCategories(): Promise<TutorCategoryRecord[]>;
  setTutorCategories(tutorId: string, categoryCodes: string[]): Promise<TutorCategoryRecord[]>;
  getTutorCategories(tutorId: string): Promise<TutorCategoryRecord[]>;

  /** Everything the profile bundle lists, read together. */
  getProfileSections(tutorId: string): Promise<{
    categories: TutorCategoryRecord[];
    qualifications: TutorQualificationRecord[];
    experiences: TutorExperienceRecord[];
    expertise: TutorSubjectExpertiseRecord[];
    languages: TutorLanguageRecord[];
    documents: TutorDocumentRecord[];
  }>;

  listQualifications(tutorId: string): Promise<TutorQualificationRecord[]>;
  findQualificationById(id: string): Promise<TutorQualificationRecord | null>;
  createQualification(
    data: Omit<TutorQualificationRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorQualificationRecord>;
  updateQualification(
    id: string,
    data: Partial<Omit<TutorQualificationRecord, 'id' | 'tutorId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorQualificationRecord>;
  deleteQualification(id: string): Promise<void>;

  listExperiences(tutorId: string): Promise<TutorExperienceRecord[]>;
  deleteExperience(id: string): Promise<void>;
  findExperienceById(id: string): Promise<TutorExperienceRecord | null>;
  createExperience(
    data: Omit<TutorExperienceRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorExperienceRecord>;
  updateExperience(
    id: string,
    data: Partial<Omit<TutorExperienceRecord, 'id' | 'tutorId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorExperienceRecord>;

  listExpertise(tutorId: string): Promise<TutorSubjectExpertiseRecord[]>;
  findExpertiseById(id: string): Promise<TutorSubjectExpertiseRecord | null>;
  createExpertise(
    data: Omit<TutorSubjectExpertiseRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorSubjectExpertiseRecord>;
  updateExpertise(
    id: string,
    data: { expertiseDescription?: string | null; experienceYears?: number },
  ): Promise<TutorSubjectExpertiseRecord>;
  deleteExpertise(id: string): Promise<void>;

  listLanguages(tutorId: string): Promise<TutorLanguageRecord[]>;
  replaceLanguages(
    tutorId: string,
    items: Array<{ languageCode: string; proficiencyLevel: string; isPrimary: boolean }>,
  ): Promise<TutorLanguageRecord[]>;

  listDocuments(tutorId: string): Promise<TutorDocumentRecord[]>;
  createDocument(
    data: Omit<TutorDocumentRecord, 'id' | 'uploadedAt' | 'createdAt'>,
  ): Promise<TutorDocumentRecord>;

  listVerificationReviews(tutorId: string): Promise<TutorVerificationReviewRecord[]>;
  createVerificationReview(
    data: Omit<TutorVerificationReviewRecord, 'id' | 'reviewedAt' | 'createdAt'>,
  ): Promise<TutorVerificationReviewRecord>;
}
