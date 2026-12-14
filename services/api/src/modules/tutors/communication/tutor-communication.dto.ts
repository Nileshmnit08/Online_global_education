import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  Matches,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ENQUIRY_CATEGORIES,
  ENQUIRY_STATUSES,
  EnquiryCategory,
  EnquiryStatus,
} from './tutor-communication.interfaces';

export class CreateTutorEnquiryDto {
  @ApiProperty()
  @IsUUID()
  tutorId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  relatedServiceId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  academicContextId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiProperty({ enum: ENQUIRY_CATEGORIES, default: 'GENERAL_ENQUIRY' })
  @IsIn(ENQUIRY_CATEGORIES)
  enquiryCategory!: EnquiryCategory;

  @ApiProperty()
  @IsString()
  @MaxLength(2000)
  @Matches(/\S/, { message: 'message must not be blank' })
  message!: string;

  @ApiPropertyOptional({ default: 'en' })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  preferredLanguage?: string;
}

export class MessageAttachmentInputDto {
  @ApiProperty()
  @IsString()
  @MaxLength(512)
  storageReference!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(255)
  fileName!: string;

  @ApiProperty({ enum: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] })
  @IsIn(['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
  mimeType!: string;

  @ApiProperty({ maximum: 10485760 })
  @IsInt()
  @Min(1)
  @Max(10485760)
  fileSize!: number;
}

export class SendTutorMessageDto {
  @ApiProperty()
  @IsString()
  @MaxLength(4000)
  @Matches(/\S/, { message: 'messageText must not be blank' })
  messageText!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  replyToMessageId?: string;

  @ApiPropertyOptional({ type: [MessageAttachmentInputDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MessageAttachmentInputDto)
  attachments?: MessageAttachmentInputDto[];
}

export class TutorEnquiryFilterDto {
  @ApiPropertyOptional({ enum: ENQUIRY_STATUSES })
  @IsOptional()
  @IsIn(ENQUIRY_STATUSES)
  status?: EnquiryStatus;
}

export class ReportConversationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  reportedMessageId?: string;

  @ApiProperty({ example: 'INAPPROPRIATE_MESSAGE' })
  @IsString()
  @MaxLength(48)
  reportCategory!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(1000)
  reportDescription!: string;
}

export class CreateConsultationRequestDto {
  @ApiProperty()
  @IsUUID()
  enquiryId!: string;

  @ApiProperty()
  @IsDateString()
  preferredStartAt!: string;

  @ApiProperty()
  @IsDateString()
  preferredEndAt!: string;

  @ApiProperty({ example: 'Asia/Kolkata' })
  @IsString()
  @MaxLength(64)
  timezone!: string;

  @ApiPropertyOptional({ enum: ['VIDEO_CALL', 'AUDIO_CALL', 'CHAT'], default: 'VIDEO_CALL' })
  @IsOptional()
  @IsIn(['VIDEO_CALL', 'AUDIO_CALL', 'CHAT'])
  consultationFormat?: string;
}

export class RespondConsultationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  tutorResponse?: string;
}

export class ProposeConsultationTimeDto {
  @ApiProperty()
  @IsDateString()
  proposedStartAt!: string;

  @ApiProperty()
  @IsDateString()
  proposedEndAt!: string;

  @ApiProperty({ example: 'Asia/Kolkata' })
  @IsString()
  @MaxLength(64)
  timezone!: string;
}

export class AdminModerationDecisionDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  resolutionNotes?: string;
}
