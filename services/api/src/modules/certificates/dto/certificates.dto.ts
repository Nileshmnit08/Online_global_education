import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class SaveCertificateRuleDto {
  @IsBoolean()
  isEnabled!: boolean;

  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  requiredExaminationIds!: string[];

  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  requiredAssignmentIds!: string[];
}

export class RevokeCertificateDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  reason!: string;
}

export class AdminCertificateQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsIn(['ISSUED', 'REVOKED'])
  status?: 'ISSUED' | 'REVOKED';

  @IsOptional()
  @IsUUID('all')
  courseId?: string;
}
