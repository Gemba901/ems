import type {
  ExecutionAction,
  ExecutionAssignment,
  ExecutionGoal,
} from '../execution/execution.types';

/** Internal selection context shared by composers; never serialised to clients. */
export interface IntelligenceSelection {
  goals: ExecutionGoal[];
  assignments: ExecutionAssignment[];
  actions: ExecutionAction[];
}
