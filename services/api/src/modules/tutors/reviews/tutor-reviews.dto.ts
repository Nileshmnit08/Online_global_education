import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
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
import { REVIEW_STATUSES, ReviewStatus } from './tutor-reviews.interfaces';

export class ReviewDimensionInputDto {
  @ApiProperty({ example: 'TEACHING_QUALITY' })
  @IsString()
  @MaxLength(48)
  dimensionCode!: string;

  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  ratingValue!: number;
}

export class SubmitTutorReviewDto {
  @ApiProperty()
  @IsUUID()
  entitlementId!: string;

  @ApiProperty({ minimum: 1, maximum: 5 })
  @IsInt()
  @Min(1)
  @Max(5)
  overallRating!: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reviewTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reviewText?: string;

  @ApiPropertyOptional({ default: 'en' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  reviewLanguage?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  anonymousPublicDisplay?: boolean;

  @ApiPropertyOptional({ type: [ReviewDimensionInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReviewDimensionInputDto)
  dimensions?: ReviewDimensionInputDto[];
}

export class UpdateTutorReviewDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  overallRating?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reviewTitle?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reviewText?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  anonymousPublicDisplay?: boolean;
}

export class ReportReviewDto {
  @ApiProperty({ example: 'HARASSMENT' })
  @IsString()
  @MaxLength(48)
  reportCategory!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(1000)
  reportDescription!: string;
}

export class TutorReviewResponseDto {
  @ApiProperty()
  @IsString()
  @MaxLength(2000)
  responseText!: string;
}

export class CreateReviewDisputeDto {
  @ApiProperty()
  @IsString()
  @MaxLength(1500)
  disputeReason!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(512)
  supportingEvidenceReference?: string;
}

export class AdminReviewFilterDto {
  @ApiPropertyOptional({ enum: REVIEW_STATUSES })
  @IsOptional()
  @IsIn(REVIEW_STATUSES)
  status?: ReviewStatus;
}

export class AdminResolveReviewActionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  resolutionNotes?: string;

  @ApiPropertyOptional({ enum: ['UPHELD', 'REJECTED'] })
  @IsOptional()
  @IsIn(['UPHELD', 'REJECTED'])
  disputeOutcome?: 'UPHELD' | 'REJECTED';
}
