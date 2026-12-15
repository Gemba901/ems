import type { Prisma } from 'db';
import type { AssignmentView } from './performance/performance-view';

/** Identifies the approved plan version behind Area 05's verified period views. */
export interface MonitoringIntelligenceAssignment extends AssignmentView {
  documentId: string;
  planVersion: number;
}

/** Alert summaries deliberately exclude acknowledgement notes and event history. */
export type MonitoringIntelligenceAlert = Pick<
  Prisma.LexMonitoringAlertGetPayload<object>,
  | 'id'
  | 'kind'
  | 'status'
  | 'title'
  | 'detail'
  | 'assignmentId'
  | 'actionId'
  | 'departmentId'
  | 'ownerId'
  | 'openedAt'
  | 'updatedAt'
  | 'closedAt'
>;

/** Caller-scoped source data for Area 07; no submitted result becomes official here. */
export interface MonitoringIntelligenceData {
  assignments: MonitoringIntelligenceAssignment[];
  alerts: MonitoringIntelligenceAlert[];
}
