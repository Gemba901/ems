import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsOptional, IsString, MaxLength, MinLength, ValidateBy, ValidationArguments } from 'class-validator';
import { ASSIGNABLE_ROLES } from '../onboarding-access';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

/** Most people one access request can name. The screens send larger selections in batches of this size. */
export const MAX_ACCESS_PEOPLE = 200;

/**
 * employeeId → the access revision the person saw, for EVERY person in the request. A change or decision always
 * applies to what was reviewed: anyone changed since then is skipped ("Changed since you opened it"), never
 * silently decided on newer details.
 */
function RevisionForEveryone() {
  return ValidateBy({
    name: 'revisionForEveryone',
    validator: {
      validate: (value: unknown, args?: ValidationArguments) => {
        const ids = (args?.object as { employeeIds?: unknown }).employeeIds;
        if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(ids)) return false;
        const seen = value as Record<string, unknown>;
        return ids.every(id => typeof id === 'string' && Number.isInteger(seen[id]) && (seen[id] as number) >= 0);
      },
      defaultMessage: () => 'Reload and review the people again: each one needs the version you checked.',
    },
  });
}
/** Change access for one person (profile) or several (Employees list). */
export class ChangeAccessDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(MAX_ACCESS_PEOPLE) @IsString({ each: true }) @MaxLength(100, { each: true }) employeeIds!: string[];
  @IsIn(ASSIGNABLE_ROLES) role!: string;
  @Transform(trim) @IsString() @MinLength(3) @MaxLength(500) reason!: string;
  /** employeeId → the access revision the Admin (or HR) saw; a person changed since is skipped. */
  @RevisionForEveryone() expectedRevisions!: Record<string, number>;
}

/** Approve or decline the access an import suggested. */
export class DecideAccessSuggestionsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(MAX_ACCESS_PEOPLE) @IsString({ each: true }) @MaxLength(100, { each: true }) employeeIds!: string[];
  @IsIn(['APPROVE', 'DECLINE']) decision!: 'APPROVE' | 'DECLINE';
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) reason?: string;
  /** The suggestion's revision as the Admin reviewed it, for every person. */
  @RevisionForEveryone() expectedRevisions!: Record<string, number>;
}

export class AccessSuggestionsQueryDto {
  @IsOptional() @IsString() @MaxLength(100) batchId?: string;
}

/** The people an access dialog is about to change, read fresh when it opens. */
export class AccessPeopleDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(MAX_ACCESS_PEOPLE) @IsString({ each: true }) @MaxLength(100, { each: true }) employeeIds!: string[];
}
