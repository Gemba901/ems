import type {
  Kra,
  KpiDefinition,
  PlanKind,
  PlanningCalendar,
  PlanningPerson,
  PlanningPillarWeights,
} from './planning.types';

/** The plan audience and dates used to resolve an approved Area 02 publication. */
export interface PlanningCalendarContext {
  kind: PlanKind;
  departmentId?: string;
  employeeId?: string;
  ownerId?: string;
  assigneeId?: string;
  startDate?: string;
  endDate?: string;
}

/** Explicit selections pin one published version, rather than the latest draft. */
export interface PlanningCalendarSelection {
  id: string;
  version: number;
}

/** Suggested EMS identities only; unresolved roles require an explicit choice. */
export interface PlanningResponsibilityDefaults {
  ownerId?: string;
  providerId?: string;
  verifierId?: string;
  approverId?: string;
  unresolved: Array<'owner' | 'provider' | 'verifier' | 'approver'>;
}

/** Read contract implemented by the existing Area 02 calendar adapter. */
export interface ApprovedPlanningCalendarProvider {
  listApproved(organizationId: string): Promise<PlanningCalendar[]>;
  resolve(
    organizationId: string,
    context: PlanningCalendarContext,
    selection?: PlanningCalendarSelection,
    available?: PlanningCalendar[],
  ): Promise<PlanningCalendar | null>;
  applicable(
    organizationId: string,
    context: PlanningCalendarContext,
    available: PlanningCalendar[],
  ): Promise<PlanningCalendar[]>;
  responsibilityDefaults(
    organizationId: string,
    calendar: PlanningCalendar,
    context: PlanningCalendarContext,
    people: PlanningPerson[],
  ): Promise<PlanningResponsibilityDefaults>;
}

/** Optional read capability; its absence never makes local defaults approved. */
export interface ApprovedPlanningPillarWeightsProvider {
  getApprovedPillarWeights(
    organizationId: string,
  ): Promise<PlanningPillarWeights | null>;
}

/** Provider contracts, implemented by the owning areas; Area 03 never creates EMS masters. */
export interface PlanningPositionReference {
  id: string;
  name: string;
  departmentId: string;
  holderIds: string[];
}

export interface OrganisationPlanningProvider {
  /** Stable EMS position IDs, including vacancies (holderIds=[]), not job-title strings. */
  getPlanningPositions(
    organizationId: string,
  ): Promise<PlanningPositionReference[]>;
  /** Null until Area 02 has published its performance calendar. */
  getApprovedPlanningCalendar(
    organizationId: string,
  ): Promise<PlanningCalendar | null>;
}

export interface ApprovedPlanningLibraryProvider {
  /** Definitions only. Assignment targets and schedules remain in Area 03. */
  getApprovedPlanningLibrary(organizationId: string): Promise<{
    kras: Kra[];
    definitions: KpiDefinition[];
  } | null>;
}
