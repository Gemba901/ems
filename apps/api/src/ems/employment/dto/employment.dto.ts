// Request bodies for Module 4: contract, reporting change (with effective date), role/level/grade, JD version (file or text), acknowledgement.
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const DATE = { strict: true } as const;
const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** 4.1 Contract dates. endDate null = no end date. */
export class UpdateEmploymentContractDto {
  @IsDateString(DATE, { message: 'Start date must be a valid calendar date.' })
  @Matches(DAY_ONLY, { message: 'Start date must be YYYY-MM-DD.' })
  startDate!: string;

  @ValidateIf((_, value) => value !== null)
  @IsDateString(DATE, { message: 'End date must be a valid calendar date.' })
  @Matches(DAY_ONLY, { message: 'End date must be YYYY-MM-DD.' })
  endDate!: string | null;
}

/** 4.2 Change of manager and/or department, effective on a date. */
export class ReportingChangeDto {
  /** "employee:<id>" or a reporting body (BOARD, COMMITTEE, MANAGEMENT_COMMITTEE, OWNER). Omit to keep the manager. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Matches(/^(?:employee:[A-Za-z0-9_-]+|BOARD|COMMITTEE|MANAGEMENT_COMMITTEE|OWNER)$/, {
    message: 'Choose an existing employee or a top-level reporting body.',
  })
  reporting?: string;

  /** Omit to keep the department. */
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @IsDateString(DATE, { message: 'Effective date must be a valid calendar date.' })
  @Matches(DAY_ONLY, { message: 'Effective date must be YYYY-MM-DD.' })
  effectiveDate!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string;
}

/** 4.3 Position, level and grade. Omitted fields are kept; "" clears level or grade. */
export class UpdateEmploymentRoleDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1, { message: 'Job title cannot be blank.' })
  @MaxLength(200)
  jobTitle?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  level?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  grade?: string;
}

/** A new JD version for a position: an uploaded file or typed text, not both. */
export class PublishJobDescriptionVersionDto {
  @IsUUID()
  departmentId!: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  jobTitle!: string;

  /** /api/uploads/files/<id>; TenantGuard confirms the file is this company's and READY. */
  @IsOptional()
  @IsString()
  @Matches(/^\/api\/uploads\/files\/[a-f0-9-]{36}$/, { message: 'Upload the file first.' })
  fileUrl?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  fileName?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(50000)
  body?: string;
}

/** Issue a version. Omit employeeIds to issue to everyone currently in the position who doesn't have it yet. */
export class IssueJobDescriptionDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  employeeIds?: string[];
}
