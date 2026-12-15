import { Type } from 'class-transformer';
import {
  IsDefined,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { EmployeeDirectoryPageDto } from '../dto/ems.dto';
import { UpdateIdentityDto } from './update-identity.dto';

export class SubmitIdentityCorrectionDto {
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UpdateIdentityDto)
  changes!: UpdateIdentityDto;

  @IsUUID()
  proofAssetId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeReason?: string;
}

export class ListIdentityCorrectionsDto extends EmployeeDirectoryPageDto {
  @IsOptional()
  @IsIn(['PENDING', 'APPROVED', 'RETURNED'])
  status?: 'PENDING' | 'APPROVED' | 'RETURNED';

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  employeeId?: string;
}

export class ReviewIdentityCorrectionDto {
  @IsIn(['APPROVE', 'RETURN'])
  decision!: 'APPROVE' | 'RETURN';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
