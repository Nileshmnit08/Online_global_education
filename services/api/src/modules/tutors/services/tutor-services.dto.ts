import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  PLATFORM_CANCELLATION_POLICIES,
  PLATFORM_RESCHEDULING_POLICIES,
  PRICING_MODELS,
  PricingModel,
  SUPPORTED_CURRENCIES,
  TEACHING_FORMATS,
  TUTOR_SERVICE_TYPES,
  TeachingFormat,
  TutorServiceRecord,
  TutorServiceType,
} from './tutor-services.interfaces';

export class CreateTutorServiceDto {
  @ApiProperty({ example: 'Class 10 Mathematics — 1-on-1 Coaching' })
  @IsString()
  @MaxLength(200)
  serviceTitle!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  serviceDescription?: string;

  @ApiProperty({ enum: TUTOR_SERVICE_TYPES })
  @IsIn(TUTOR_SERVICE_TYPES)
  serviceType!: TutorServiceType;

  @ApiProperty({ enum: TEACHING_FORMATS, default: 'LIVE_ONLINE' })
  @IsIn(TEACHING_FORMATS)
  teachingFormat!: TeachingFormat;

  @ApiProperty()
  @IsUUID()
  academicPathwayId!: string;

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

  @ApiPropertyOptional({ enum: PLATFORM_CANCELLATION_POLICIES })
  @IsOptional()
  @IsIn(PLATFORM_CANCELLATION_POLICIES)
  cancellationPolicyCode?: string;

  @ApiPropertyOptional({ enum: PLATFORM_RESCHEDULING_POLICIES })
  @IsOptional()
  @IsIn(PLATFORM_RESCHEDULING_POLICIES)
  reschedulingPolicyCode?: string;
}

export class UpdateTutorServiceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  serviceTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  serviceDescription?: string;

  @ApiPropertyOptional({ enum: TEACHING_FORMATS })
  @IsOptional()
  @IsIn(TEACHING_FORMATS)
  teachingFormat?: TeachingFormat;
}

export class UpdateServiceCapacityDto {
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(500)
  minimumStudents!: number;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(500)
  maximumStudents!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  recommendedStudents?: number;
}

export class ServiceDurationItemDto {
  @ApiProperty({ example: 60 })
  @IsInt()
  @Min(15)
  @Max(240)
  durationMinutes!: number;

  @ApiProperty()
  @IsBoolean()
  isEnabled!: boolean;
}

export class UpdateServiceDurationsDto {
  @ApiProperty({ type: [ServiceDurationItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ServiceDurationItemDto)
  durations!: ServiceDurationItemDto[];
}

export class UpdateServiceLanguagesDto {
  @ApiProperty({ example: ['en', 'hi'] })
  @IsArray()
  @IsString({ each: true })
  languageCodes!: string[];
}

export class CreateServicePricingDto {
  @ApiProperty({ enum: PRICING_MODELS })
  @IsIn(PRICING_MODELS)
  pricingModel!: PricingModel;

  @ApiProperty({ description: 'Monetary amount in minor units (e.g., 50000 paise = INR 500.00)' })
  @IsInt()
  @Min(1)
  amountMinor!: number;

  @ApiProperty({ enum: SUPPORTED_CURRENCIES })
  @IsIn(SUPPORTED_CURRENCIES)
  currencyCode!: string;

  @ApiPropertyOptional({ description: 'Per-student amount in minor units for group sessions' })
  @IsOptional()
  @IsInt()
  @Min(1)
  pricePerStudentMinor?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effectiveFrom?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  effectiveUntil?: string;
}

export class AdminServiceQueryDto {
  @ApiPropertyOptional({ enum: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'SUSPENDED'])
  status?: TutorServiceRecord['publicationStatus'];
}

export class AdminServiceDecisionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reviewNotes?: string;
}
