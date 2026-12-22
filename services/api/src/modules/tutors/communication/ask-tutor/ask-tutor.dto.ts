import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

export const QUERY_STATUSES = ['NEW', 'IN_PROGRESS', 'RESPONDED', 'RESOLVED'] as const;
export type QueryStatus = (typeof QUERY_STATUSES)[number];
export const QUESTION_MAX = 2000;
export const REPLY_MAX = 4000;
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_MIME = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_ATTACHMENTS = 3;
/** Questions one student may ask in 24 hours. */
export const DAILY_QUESTION_LIMIT = 50;

export class AttachmentRefDto {
  @ApiProperty({ description: 'The storageReference returned by the attachment upload step' }) @IsString() @MaxLength(512)
  storageReference!: string;

  @ApiProperty() @IsString() @MaxLength(255)
  fileName!: string;

  @ApiProperty({ enum: ATTACHMENT_MIME }) @IsIn(ATTACHMENT_MIME as unknown as string[])
  mimeType!: string;

  @ApiProperty({ maximum: ATTACHMENT_MAX_BYTES }) @IsInt() @Min(1) @Max(ATTACHMENT_MAX_BYTES)
  fileSize!: number;
}

export class InitiateAttachmentDto {
  @ApiProperty() @IsString() @MaxLength(255) @Matches(/\S/)
  fileName!: string;

  @ApiProperty({ enum: ATTACHMENT_MIME }) @IsIn(ATTACHMENT_MIME as unknown as string[])
  mimeType!: string;

  @ApiProperty({ maximum: ATTACHMENT_MAX_BYTES }) @IsInt() @Min(1) @Max(ATTACHMENT_MAX_BYTES)
  fileSize!: number;
}

export class CreateQuestionDto {
  @ApiProperty({ description: 'tutor_profiles.id from the options list' }) @IsUUID()
  tutorId!: string;

  @ApiProperty() @IsUUID()
  courseId!: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  moduleId?: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  lessonId?: string;

  @ApiProperty({ maxLength: QUESTION_MAX }) @IsString() @MaxLength(QUESTION_MAX) @Matches(/\S/, { message: 'question must not be blank' })
  question!: string;

  @ApiProperty({ enum: ['TEXT', 'VOICE'] }) @IsIn(['TEXT', 'VOICE'])
  inputMethod!: 'TEXT' | 'VOICE';

  @ApiPropertyOptional({ description: 'Language the student typed or spoke in (BCP 47, e.g. en-IN). Never used to translate.' })
  @IsOptional() @IsString() @Matches(/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/, { message: 'inputLanguage must be a language tag such as en-IN' })
  inputLanguage?: string;

  @ApiProperty({ description: 'Client-generated; submitting the same id again returns the first question' }) @IsUUID()
  requestId!: string;

  @ApiPropertyOptional({ type: [AttachmentRefDto] }) @IsOptional() @IsArray() @ArrayMaxSize(MAX_ATTACHMENTS) @ValidateNested({ each: true }) @Type(() => AttachmentRefDto)
  attachments?: AttachmentRefDto[];
}

export class ReplyDto {
  @ApiProperty({ maxLength: REPLY_MAX }) @IsString() @MaxLength(REPLY_MAX) @Matches(/\S/, { message: 'message must not be blank' })
  message!: string;

  @ApiPropertyOptional({ type: [AttachmentRefDto] }) @IsOptional() @IsArray() @ArrayMaxSize(MAX_ATTACHMENTS) @ValidateNested({ each: true }) @Type(() => AttachmentRefDto)
  attachments?: AttachmentRefDto[];
}

export class QuestionListQueryDto {
  @ApiPropertyOptional({ enum: QUERY_STATUSES }) @IsOptional() @IsIn(QUERY_STATUSES as unknown as string[])
  status?: QueryStatus;

  @ApiPropertyOptional({ minimum: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000)
  page?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 50 }) @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50)
  pageSize?: number;
}

export class TutorQueryListQueryDto extends QuestionListQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID()
  subjectId?: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID()
  studentId?: string;
}

export class ChaptersQueryDto {
  @ApiProperty() @IsUUID()
  courseId!: string;
}
