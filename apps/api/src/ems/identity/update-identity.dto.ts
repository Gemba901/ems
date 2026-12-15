import { IsBoolean, IsDateString, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/** An omitted field is unchanged. Explicit null removes an existing value. */
export class UpdateIdentityDto {
  @IsOptional() @IsString() @MaxLength(100)
  nationalId?: string | null;

  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/)
  nationalIdExpiryDate?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  taxPinNumber?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  socialSecurityNumber?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  healthInsuranceNumber?: string | null;

  @IsOptional() @IsBoolean()
  passportRequired?: boolean | null;

  @IsOptional() @IsString() @MaxLength(100)
  passportNumber?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  passportIssuingCountry?: string | null;

  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/)
  passportExpiryDate?: string | null;

  @IsOptional() @IsBoolean()
  workPermitRequired?: boolean | null;

  @IsOptional() @IsString() @MaxLength(100)
  workPermitNumber?: string | null;

  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/)
  workPermitExpiryDate?: string | null;

  @IsOptional() @IsBoolean()
  policeClearanceSubmitted?: boolean | null;

  @IsOptional() @IsString() @MaxLength(100)
  policeClearanceCertificateNumber?: string | null;

  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/)
  policeClearanceIssueDate?: string | null;

  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/)
  policeClearanceNextDueDate?: string | null;

  @IsOptional() @IsBoolean()
  drivingLicenceRequired?: boolean | null;

  @IsOptional() @IsString() @MaxLength(100)
  drivingLicenceNumber?: string | null;

  @IsOptional() @IsString() @MaxLength(100)
  drivingLicenceClass?: string | null;

  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/)
  drivingLicenceExpiryDate?: string | null;

  @IsOptional() @IsBoolean()
  occupationalLicenceRequired?: boolean | null;

  @IsOptional() @IsString() @MaxLength(100)
  occupationalLicence?: string | null;

  @IsOptional() @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/)
  occupationalLicenceExpiryDate?: string | null;

  @IsOptional() @IsString() @Matches(/^\/api\/uploads\/files\/[\da-f-]{36}$/i)
  avatarUrl?: string | null;
}
