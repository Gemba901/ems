import { IsObject } from 'class-validator';

/**
 * Life cycle → a module → Edit a section. `values` are the details HR typed; `expected` the same details as HR
 * saw them when the dialog opened, so a change someone else saved in the meantime isn't overwritten.
 * Both are { detail key: text or null }; the service checks every key and value.
 */
export class UpdateRecordSectionDto {
  @IsObject() values!: Record<string, unknown>;
  @IsObject() expected!: Record<string, unknown>;
}
