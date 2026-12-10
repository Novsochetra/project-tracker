import type { WorkflowAction } from '@tracker/shared';

export interface WorkflowStepRow {
  id: string;
  projectId: string;
  statusId: string;
  name: string;
  instructions: string;
  x: number;
  y: number;
  position: number;
  createdAt: number;
}

export interface WorkflowArrowRow {
  id: string;
  projectId: string;
  fromStepId: string;
  toStepId: string;
  action: WorkflowAction;
  condition: string;
  position: number;
}

export interface WorkflowTables {
  workflowSteps: WorkflowStepRow;
  workflowArrows: WorkflowArrowRow;
}
