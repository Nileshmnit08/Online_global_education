import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsTimeZone,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import {
  ALLOWED_TUTOR_DOC_MIME_TYPES,
  MAX_TUTOR_DOC_FILE_SIZE_BYTES,
  TUTOR_VERIFICATION_STATUSES,
  TutorVerificationStatus,
} from '../interfaces/tutors.interfaces';

export class InitTutorOnboardingDto {
  @ApiPropertyOptional({ example: ['SCHOOL_TEACHER', 'SUBJECT_EXPERT'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categoryCodes?: string[];
}

export class UpdateTutorProfileDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  professionalDisplayName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  headline?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  professionalBio?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  countryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  city?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @ValidateIf((o: { timezone?: string }) => o.timezone !== '')
  @IsTimeZone({ message: 'timezone must be a time zone name such as Asia/Kolkata' })
  @MaxLength(64)
  timezone?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  currentDesignation?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  organisationName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(80)
  experienceYears?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(512)
  profilePhotoReference?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categoryCodes?: string[];
}

export class CreateTutorQualificationDto {
  @ApiProperty({ example: 'BVSc & AH' })
  @IsString()
  @MaxLength(160)
  qualificationName!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(200)
  institutionName!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  specialisation?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  countryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1950)
  @Max(2100)
  completionYear?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(512)
  documentReference?: string;
}

export class UpdateTutorQualificationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  qualificationName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  institutionName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  specialisation?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1950)
  @Max(2100)
  completionYear?: number;
}

export class CreateTutorExperienceDto {
  @ApiProperty()
  @IsString()
  @MaxLength(200)
  organisationName!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(160)
  designation!: string;

  @ApiProperty()
  @IsDateString()
  startDate!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  currentlyWorking?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;
}

export class UpdateTutorExperienceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  organisationName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(160)
  designation?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  currentlyWorking?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;
}

export class CreateTutorExpertiseDto {
  @ApiProperty()
  @IsUUID()
  educationPathwayId!: string;

  @ApiProperty()
  @IsUUID()
  subjectId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  educationLevelId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  expertiseDescription?: string;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(80)
  experienceYears?: number;
}

/** Several expertise entries added in one request. */
export class CreateTutorExpertiseBatchDto {
  @ApiProperty({ type: [CreateTutorExpertiseDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => CreateTutorExpertiseDto)
  items!: CreateTutorExpertiseDto[];
}

/** What a tutor may change on an existing expertise entry. The subject, pathway, level and course cannot be changed. */
export class UpdateTutorExpertiseDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  expertiseDescription?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(80)
  experienceYears?: number;
}

export class TutorLanguageItemDto {
  @ApiProperty({ example: 'en' })
  @IsString()
  @MaxLength(16)
  languageCode!: string;

  @ApiProperty({ example: 'NATIVE' })
  @IsString()
  @MaxLength(32)
  proficiencyLevel!: string;

  @ApiProperty()
  @IsBoolean()
  isPrimary!: boolean;
}

export class UpdateTutorLanguagesDto {
  @ApiProperty({ type: [TutorLanguageItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TutorLanguageItemDto)
  languages!: TutorLanguageItemDto[];
}

export class UploadTutorDocumentDto {
  @ApiProperty({ example: 'DEGREE_CERTIFICATE' })
  @IsString()
  @MaxLength(64)
  documentType!: string;

  @ApiProperty({ example: 'bvsc-degree.pdf' })
  @IsString()
  @MaxLength(255)
  documentName!: string;

  @ApiProperty({ example: 'private/tutors/<your tutor id>/bvsc-degree.pdf' })
  @IsString()
  @MaxLength(512)
  storageReference!: string;

  @ApiProperty({ enum: ALLOWED_TUTOR_DOC_MIME_TYPES })
  @IsIn(ALLOWED_TUTOR_DOC_MIME_TYPES)
  mimeType!: string;

  @ApiProperty({ maximum: MAX_TUTOR_DOC_FILE_SIZE_BYTES })
  @IsInt()
  @Min(1)
  @Max(MAX_TUTOR_DOC_FILE_SIZE_BYTES)
  fileSize!: number;
}

export class SubmitTutorApplicationDto {
  @ApiProperty()
  @IsBoolean()
  declarationAccepted!: boolean;
}

export class AdminTutorApplicationsQueryDto {
  @ApiPropertyOptional({ enum: TUTOR_VERIFICATION_STATUSES })
  @IsOptional()
  @IsIn(TUTOR_VERIFICATION_STATUSES)
  status?: TutorVerificationStatus;

  @ApiPropertyOptional({ description: 'Part of the tutor name or email' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  query?: string;

  @ApiPropertyOptional({ default: 25, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class AdminTutorDecisionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reviewNotes?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  additionalInformationRequested?: string;
}

export const DOCUMENT_REVIEW_DECISIONS = ['APPROVED', 'REJECTED', 'REPLACEMENT_REQUESTED'] as const;
export type DocumentReviewDecision = (typeof DOCUMENT_REVIEW_DECISIONS)[number];

export class ReviewTutorDocumentDto {
  @ApiProperty({ enum: DOCUMENT_REVIEW_DECISIONS })
  @IsIn(DOCUMENT_REVIEW_DECISIONS)
  decision!: DocumentReviewDecision;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
