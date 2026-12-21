import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';
import { TimeZoneQueryDto } from '../../classes/classes.dto';

export class ParentMonthlyAttendanceQueryDto extends TimeZoneQueryDto {
  /** A calendar month, `YYYY-MM`. Leave out for the current month in the given time zone. */
  @ApiPropertyOptional({ example: '2026-11' })
  @IsOptional()
  @Matches(/^(19|20)\d{2}-(0[1-9]|1[0-2])$/, { message: 'month must be YYYY-MM' })
  month?: string;
}
