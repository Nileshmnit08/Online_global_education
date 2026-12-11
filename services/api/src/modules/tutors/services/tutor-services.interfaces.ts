export const TUTOR_SERVICES_REPOSITORY = Symbol('TUTOR_SERVICES_REPOSITORY');

export const TUTOR_SERVICE_TYPES = [
  'ONE_TO_ONE',
  'GROUP_SESSION',
  'SMALL_GROUP',
  'COURSE_BASED',
  'DOUBT_SOLVING',
  'EXAM_PREPARATION',
  'WORKSHOP',
  'CONSULTATION',
] as const;

export type TutorServiceType = (typeof TUTOR_SERVICE_TYPES)[number];

export const TEACHING_FORMATS = [
  'LIVE_ONLINE',
  'RECORDED',
  'HYBRID',
  'ASYNCHRONOUS',
] as const;

export type TeachingFormat = (typeof TEACHING_FORMATS)[number];

export const PRICING_MODELS = [
  'PER_SESSION',
  'PER_STUDENT',
  'PACKAGE',
  'COURSE_FEE',
] as const;

export type PricingModel = (typeof PRICING_MODELS)[number];

export const SUPPORTED_CURRENCIES = [
  'INR',
  'USD',
  'GBP',
  'CAD',
  'AUD',
  'EUR',
  'SGD',
  'AED',
] as const;

export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export const PLATFORM_CANCELLATION_POLICIES = ['STANDARD_24H', 'FLEXIBLE_12H', 'STRICT_48H'] as const;
export const PLATFORM_RESCHEDULING_POLICIES = ['STANDARD_12H', 'FLEXIBLE_6H', 'STRICT_24H'] as const;

export interface TutorServiceRecord {
  id: string;
  tutorId: string;
  serviceTitle: string;
  serviceDescription: string | null;
  serviceType: TutorServiceType;
  teachingFormat: TeachingFormat;
  academicPathwayId: string;
  subjectId: string;
  courseId: string | null;
  educationLevelId: string | null;
  serviceStatus: 'DRAFT' | 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  publicationStatus: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorServiceDurationRecord {
  id: string;
  serviceId: string;
  durationMinutes: number;
  isEnabled: boolean;
  createdAt: Date;
}

export interface TutorServiceLanguageRecord {
  id: string;
  serviceId: string;
  languageCode: string;
  createdAt: Date;
}

export interface TutorServiceCapacityRecord {
  id: string;
  serviceId: string;
  minimumStudents: number;
  maximumStudents: number;
  recommendedStudents: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorServicePricingRecord {
  id: string;
  serviceId: string;
  pricingModel: PricingModel;
  amountMinor: number;
  currencyCode: string;
  pricePerStudentMinor: number | null;
  effectiveFrom: Date;
  effectiveUntil: Date | null;
  pricingStatus: 'ACTIVE' | 'SUPERSEDED' | 'INACTIVE';
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorServicePackageRecord {
  id: string;
  serviceId: string;
  packageName: string;
  sessionCount: number;
  totalDurationMinutes: number;
  packagePriceMinor: number;
  currencyCode: string;
  validityDays: number;
  packageStatus: 'ACTIVE' | 'INACTIVE';
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorServicePolicyRecord {
  id: string;
  serviceId: string;
  cancellationPolicyCode: string;
  reschedulingPolicyCode: string;
  noShowPolicyCode: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface TutorServiceReviewRecord {
  id: string;
  serviceId: string;
  reviewerUserId: string;
  reviewStatus: string;
  reviewNotes: string | null;
  reviewedAt: Date;
  createdAt: Date;
}

export interface ITutorServicesRepository {
  listServicesByTutor(tutorId: string): Promise<TutorServiceRecord[]>;
  listAllServices(filter?: {
    publicationStatus?: TutorServiceRecord['publicationStatus'];
  }): Promise<TutorServiceRecord[]>;
  findServiceById(id: string): Promise<TutorServiceRecord | null>;
  createService(
    data: Omit<TutorServiceRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorServiceRecord>;
  updateService(
    id: string,
    data: Partial<Omit<TutorServiceRecord, 'id' | 'tutorId' | 'createdAt' | 'updatedAt'>>,
  ): Promise<TutorServiceRecord>;

  listDurations(serviceId: string): Promise<TutorServiceDurationRecord[]>;
  replaceDurations(
    serviceId: string,
    durations: Array<{ durationMinutes: number; isEnabled: boolean }>,
  ): Promise<TutorServiceDurationRecord[]>;

  listLanguages(serviceId: string): Promise<TutorServiceLanguageRecord[]>;
  replaceLanguages(serviceId: string, languageCodes: string[]): Promise<TutorServiceLanguageRecord[]>;

  getCapacity(serviceId: string): Promise<TutorServiceCapacityRecord | null>;
  upsertCapacity(
    serviceId: string,
    data: { minimumStudents: number; maximumStudents: number; recommendedStudents: number | null },
  ): Promise<TutorServiceCapacityRecord>;

  listPricingVersions(serviceId: string): Promise<TutorServicePricingRecord[]>;
  createPricingVersion(
    data: Omit<TutorServicePricingRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorServicePricingRecord>;
  supersedeActivePricing(serviceId: string): Promise<void>;

  listPackages(serviceId: string): Promise<TutorServicePackageRecord[]>;
  createPackage(
    data: Omit<TutorServicePackageRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<TutorServicePackageRecord>;

  getPolicy(serviceId: string): Promise<TutorServicePolicyRecord | null>;
  upsertPolicy(
    serviceId: string,
    data: { cancellationPolicyCode: string; reschedulingPolicyCode: string; noShowPolicyCode: string },
  ): Promise<TutorServicePolicyRecord>;

  listReviews(serviceId: string): Promise<TutorServiceReviewRecord[]>;
  createReview(
    data: Omit<TutorServiceReviewRecord, 'id' | 'reviewedAt' | 'createdAt'>,
  ): Promise<TutorServiceReviewRecord>;
}
