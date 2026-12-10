// The moves an arrow can carry. Moving a ticket to another status (move_ticket) is no arrow: it
// stays free, as the owner asked.
export const WORKFLOW_ACTIONS = ['claim', 'submit', 'approve', 'request_changes'] as const;

export type WorkflowAction = (typeof WORKFLOW_ACTIONS)[number];

export const WORKFLOW_ACTION_LABELS: Record<WorkflowAction, string> = {
  claim: 'Claim',
  submit: 'Submit',
  approve: 'Approve',
  request_changes: 'Request changes',
};

// Plain numbers as well as in the API's schemas, so the web app reads them without loading zod.
// They keep what an agent reads of a workflow bounded.
export const WORKFLOW_STEPS_MAX = 40;
export const WORKFLOW_ARROWS_MAX = 120;
export const WORKFLOW_STEP_NAME_MAX = 60;
export const WORKFLOW_STEP_INSTRUCTIONS_MAX = 5_000;
export const WORKFLOW_CONDITION_MAX = 200;
// Postgres integers stop at 2^31 − 1; a canvas never needs more than this.
export const WORKFLOW_COORDINATE_MAX = 1_000_000;

export interface WorkflowStep {
  id: string;
  projectId: string;
  // The status a ticket shows while it is at this step.
  statusId: string;
  name: string;
  instructions: string;
  x: number;
  y: number;
  position: number;
  createdAt: number;
}

export interface WorkflowArrow {
  id: string;
  projectId: string;
  fromStepId: string;
  toStepId: string;
  action: WorkflowAction;
  // When an agent takes it, in the person's words; '' for always.
  condition: string;
  position: number;
}

export interface Workflow {
  // Raised by every save, so two saves can't overwrite each other.
  version: number;
  steps: WorkflowStep[];
  arrows: WorkflowArrow[];
}

// A graph as the person edits it and sends it to be saved: order gives the positions.
export type WorkflowDraftStep = Pick<
  WorkflowStep,
  'id' | 'statusId' | 'name' | 'instructions' | 'x' | 'y'
>;

export type WorkflowDraftArrow = Pick<
  WorkflowArrow,
  'id' | 'fromStepId' | 'toStepId' | 'action' | 'condition'
>;

export interface WorkflowDraft {
  steps: WorkflowDraftStep[];
  arrows: WorkflowDraftArrow[];
}

export interface WorkflowProblem {
  message: string;
  stepId?: string;
  arrowId?: string;
}
