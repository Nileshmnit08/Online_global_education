export const TUTOR_DISCOVERY_REPOSITORY = Symbol('TUTOR_DISCOVERY_REPOSITORY');

export const PUBLIC_PROFILE_STATUSES = [
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'PUBLISHED',
  'UNPUBLISHED',
  'REJECTED',
  'SUSPENDED',
] as const;

export type PublicProfileStatus = (typeof PUBLIC_PROFILE_STATUSES)[number];

export interface TutorPublicProfileSettingRecord {
  id: string;
  tutorId: string;
  publicationStatus: PublicProfileStatus;
  publicDisplayName: string | null;
  publicBiography: string | null;
  showCountry: boolean;
  showCity: boolean;
  showQualifications: boolean;
  showExperience: boolean;
  showContactInformation: boolean;
  seoSlug: string | null;
  publishedAt: Date | null;
  unpublishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorPublicationReviewRecord {
  id: string;
  tutorId: string;
  submittedBy: string;
  reviewedBy: string | null;
  reviewStatus: string;
  reviewNotes: string | null;
  rejectionReason: string | null;
  submittedAt: Date;
  reviewedAt: Date | null;
  createdAt: Date;
}

export interface TutorFavouriteRecord {
  id: string;
  studentId: string;
  tutorId: string;
  createdAt: Date;
}

export interface TutorSearchProjection {
  tutorId: string;
  seoSlug: string;
  displayName: string;
  headline: string | null;
  biography: string | null;
  experienceYears: number;
  verified: boolean;
  pathwayIds: string[];
  subjectIds: string[];
  courseIds: string[];
  educationLevelIds: string[];
  languages: string[];
  teachingFormats: string[];
  serviceTypes: string[];
  startingPriceMinor: number | null;
  currencyCode: string | null;
}

export interface ITutorDiscoveryRepository {
  getPublicSettings(tutorId: string): Promise<TutorPublicProfileSettingRecord | null>;
  findPublicSettingsBySlug(slug: string): Promise<TutorPublicProfileSettingRecord | null>;
  listPublicSettings(filter?: {
    publicationStatus?: PublicProfileStatus;
  }): Promise<TutorPublicProfileSettingRecord[]>;
  upsertPublicSettings(
    tutorId: string,
    data: Partial<
      Omit<TutorPublicProfileSettingRecord, 'id' | 'tutorId' | 'createdAt' | 'updatedAt'>
    >,
  ): Promise<TutorPublicProfileSettingRecord>;

  createPublicationReview(
    data: Omit<
      TutorPublicationReviewRecord,
      'id' | 'reviewedBy' | 'reviewNotes' | 'rejectionReason' | 'submittedAt' | 'reviewedAt' | 'createdAt'
    >,
  ): Promise<TutorPublicationReviewRecord>;
  listPublicationReviews(tutorId: string): Promise<TutorPublicationReviewRecord[]>;
  updateLatestPublicationReview(
    tutorId: string,
    data: Partial<
      Pick<
        TutorPublicationReviewRecord,
        'reviewedBy' | 'reviewStatus' | 'reviewNotes' | 'rejectionReason' | 'reviewedAt'
      >
    >,
  ): Promise<void>;

  listFavourites(studentId: string): Promise<TutorFavouriteRecord[]>;
  addFavourite(studentId: string, tutorId: string): Promise<TutorFavouriteRecord>;
  removeFavourite(studentId: string, tutorId: string): Promise<void>;

  recordSearchEvent(data: {
    userId: string | null;
    searchQuery: string | null;
    selectedFilters: Record<string, unknown>;
    resultCount: number;
  }): Promise<void>;
}
