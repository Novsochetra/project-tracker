export const WORKFLOW_VERBS = {
  claim: 'picked up the ticket',
  submit: 'submitted the work',
  approve: 'approved the work',
  requestChanges: 'requested changes',
} as const;

export type WorkflowVerb = (typeof WORKFLOW_VERBS)[keyof typeof WORKFLOW_VERBS];

export const statusChangedText = (statusName: string): string => `changed status to ${statusName}`;

export const workflowMoveText = (verb: WorkflowVerb, statusName: string): string =>
  `${verb} and moved it to ${statusName}`;

export const stepChangedText = (stepName: string): string => `changed step to ${stepName}`;

// A status with several steps also names the step the ticket went to: "Need review › QA".
export const placeName = (
  statusName: string,
  step: { name: string } | null,
  stepsInStatus: number,
): string => (step && stepsInStatus > 1 ? `${statusName} › ${step.name}` : statusName);
