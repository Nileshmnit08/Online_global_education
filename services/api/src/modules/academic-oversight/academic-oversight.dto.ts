import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { ACCOUNT_LIFECYCLE_STATUSES } from '../users/interfaces/users.interfaces';
import { ENROLMENT_STATUSES } from './academic-oversight.rules';

export class PageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class StudentListQueryDto extends PageQueryDto {
  /** Students who have a course enrolment in this status. */
  @IsOptional()
  @IsIn(ENROLMENT_STATUSES)
  enrolmentStatus?: string;
}

export class TutorListQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(ACCOUNT_LIFECYCLE_STATUSES)
  accountStatus?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  verificationStatus?: string;

  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @IsOptional()
  @IsDateString()
  toDate?: string;
}

export class EnrolmentListQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(ENROLMENT_STATUSES)
  status?: string;

  @IsOptional()
  @IsUUID('all')
  courseId?: string;

  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @IsOptional()
  @IsDateString()
  toDate?: string;
}
