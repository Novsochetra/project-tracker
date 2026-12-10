import {
  isDoneCategory,
  sortStatuses,
  WORKFLOW_ACTION_LABELS,
  type Status,
  type StatusCategory,
  type Workflow,
  type WorkflowAction,
  type WorkflowDraft,
  type WorkflowDraftArrow,
  type WorkflowDraftStep,
  type WorkflowInput,
  type WorkflowProblem,
} from '@tracker/shared';

const byPosition = <T extends { position: number }>(items: readonly T[]): T[] =>
  [...items].sort((left, right) => left.position - right.position);

// The editor's copy of the saved graph, in the saved order, which decides a status's first step.
export function draftOf(workflow: Pick<Workflow, 'steps' | 'arrows'>): WorkflowDraft {
  return {
    steps: byPosition(workflow.steps).map(({ id, statusId, name, instructions, x, y }) => ({
      id,
      statusId,
      name,
      instructions,
      x,
      y,
    })),
    arrows: byPosition(workflow.arrows).map(({ id, fromStepId, toStepId, action, condition }) => ({
      id,
      fromStepId,
      toStepId,
      action,
      condition,
    })),
  };
}

// A canvas drag lands between pixels; the server keeps whole ones.
export const saveInput = (version: number, draft: WorkflowDraft): WorkflowInput => ({
  version,
  steps: draft.steps.map((step) => ({ ...step, x: Math.round(step.x), y: Math.round(step.y) })),
  arrows: draft.arrows,
});

export const draftChanged = (initial: WorkflowDraft, draft: WorkflowDraft): boolean =>
  JSON.stringify(initial) !== JSON.stringify(draft);

// The server gives a step or arrow it doesn't know an id of its own, so this only has to be unique
// within the draft.
export const newDraftId = (kind: 'step' | 'arrow'): string =>
  `new-${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const statusOf = (statuses: readonly Status[], statusId: string): Status | undefined =>
  statuses.find((status) => status.id === statusId);

export function isDoneStep(step: WorkflowDraftStep, statuses: readonly Status[]): boolean {
  const category = statusOf(statuses, step.statusId)?.category;

  return category !== undefined && isDoneCategory(category);
}

// The phone lists steps as the board shows its columns: by status, then in the draft's order.
export function stepsInStatusOrder(
  steps: readonly WorkflowDraftStep[],
  statuses: readonly Status[],
): WorkflowDraftStep[] {
  const rank = new Map(sortStatuses(statuses).map((status, index) => [status.id, index]));
  const order = new Map(steps.map((step, index) => [step.id, index]));
  const rankOf = (step: WorkflowDraftStep) => rank.get(step.statusId) ?? Number.MAX_SAFE_INTEGER;
  const orderOf = (step: WorkflowDraftStep) => order.get(step.id) ?? 0;

  return [...steps].sort(
    (left, right) => rankOf(left) - rankOf(right) || orderOf(left) - orderOf(right),
  );
}

export interface NextMove {
  arrow: WorkflowDraftArrow;
  target: WorkflowDraftStep | undefined;
}

export const movesFrom = (draft: WorkflowDraft, stepId: string): NextMove[] =>
  draft.arrows
    .filter((arrow) => arrow.fromStepId === stepId)
    .map((arrow) => ({ arrow, target: draft.steps.find((step) => step.id === arrow.toStepId) }));

export const stepName = (step: WorkflowDraftStep | undefined): string =>
  step?.name.trim() || 'Unnamed step';

type Route = Pick<WorkflowDraftArrow, 'fromStepId' | 'toStepId'>;

// An arrow back to its own step does the action's write and leaves the ticket where it is.
export const staysPut = (route: Route): boolean => route.fromStepId === route.toStepId;

export const moveLabel = (
  arrow: Route & Pick<WorkflowDraftArrow, 'action'>,
  target: WorkflowDraftStep | undefined,
): string =>
  `${WORKFLOW_ACTION_LABELS[arrow.action]} → ${staysPut(arrow) ? 'stays here' : stepName(target)}`;

// A step offered as where an arrow leads: its own reads as staying.
export const targetName = (fromId: string, step: WorkflowDraftStep): string =>
  step.id === fromId ? 'Stays here' : stepName(step);

export const routeTitle = (
  from: WorkflowDraftStep | undefined,
  to: WorkflowDraftStep | undefined,
): string =>
  from && from.id === to?.id
    ? `${stepName(from)} → stays here`
    : `${stepName(from)} → ${stepName(to)}`;

// Where an arrow may lead from a step: back to itself too, but never into Done. With an action, not
// to a step that action already leads to.
export function arrowTargets(
  draft: WorkflowDraft,
  statuses: readonly Status[],
  fromId: string,
  action?: WorkflowAction,
): WorkflowDraftStep[] {
  const taken = new Set(
    draft.arrows
      .filter((arrow) => arrow.fromStepId === fromId && arrow.action === action)
      .map((arrow) => arrow.toStepId),
  );

  return draft.steps.filter((step) => !isDoneStep(step, statuses) && !taken.has(step.id));
}

// Whether a problem is about the step itself or one of the arrows that leave it, as the phone's
// list shows it on the step's row.
export function concernsStep(
  problem: WorkflowProblem | null,
  draft: WorkflowDraft,
  stepId: string,
): boolean {
  if (!problem) return false;

  if (problem.stepId === stepId) return true;

  const arrow = draft.arrows.find((candidate) => candidate.id === problem.arrowId);

  return arrow?.fromStepId === stepId;
}

type Suggestions = Partial<Record<StatusCategory, Partial<Record<StatusCategory, WorkflowAction>>>>;

// The move today's flow makes between two kinds of status (architecture §1.2).
const SUGGESTED: Suggestions = {
  todo: { in_progress: 'claim' },
  in_progress: { in_review: 'submit', in_progress: 'claim' },
  in_review: { reviewed: 'approve', todo: 'request_changes', in_progress: 'request_changes' },
};

// The action a new arrow offers first, from the kinds of status it joins.
export function suggestAction(
  statuses: readonly Status[],
  from: WorkflowDraftStep | undefined,
  to: WorkflowDraftStep | undefined,
): WorkflowAction {
  const fromCategory = from && statusOf(statuses, from.statusId)?.category;
  const toCategory = to && statusOf(statuses, to.statusId)?.category;
  if (!fromCategory || !toCategory) return 'submit';

  return SUGGESTED[fromCategory]?.[toCategory] ?? (fromCategory === 'todo' ? 'claim' : 'submit');
}

// What an arrow's chip on the canvas says.
export const chipText = (arrow: Pick<WorkflowDraftArrow, 'action' | 'condition'>): string => {
  const condition = arrow.condition.trim();
  const action = WORKFLOW_ACTION_LABELS[arrow.action];

  return condition ? `${action} · when ${condition}` : action;
};
