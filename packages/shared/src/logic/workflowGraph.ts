import type { Status, StatusCategory } from '../domain/status';
import { isDoneCategory } from '../domain/status';
import type {
  WorkflowAction,
  WorkflowArrow,
  WorkflowDraft,
  WorkflowDraftArrow,
  WorkflowDraftStep,
  WorkflowStep,
} from '../domain/workflow';
import { findStatusByCategory, resolveStatus, sortStatuses } from './statuses';

// How far apart steps are laid left to right on the canvas.
export const WORKFLOW_STEP_SPACING = 320;

interface DefaultArrow {
  from: StatusCategory;
  action: WorkflowAction;
  to: StatusCategory;
}

// The flow every project had before workflows (architecture §1.2).
const DEFAULT_ARROWS: readonly DefaultArrow[] = [
  { from: 'todo', action: 'claim', to: 'in_progress' },
  { from: 'in_progress', action: 'submit', to: 'in_review' },
  { from: 'in_review', action: 'approve', to: 'reviewed' },
  { from: 'in_review', action: 'request_changes', to: 'todo' },
];

// Ids made from the status ids, which are unique across projects, so the same statuses always
// give the same draft and the server can store it as it is.
const stepIdOf = (status: Pick<Status, 'id'>): string => `step-${status.id}`;

function defaultArrow(
  statuses: readonly Status[],
  { from, action, to }: DefaultArrow,
): WorkflowDraftArrow[] {
  const source = findStatusByCategory(statuses, from);
  if (!source) return [];

  const target = resolveStatus(statuses, to);
  if (target.id === source.id || isDoneCategory(target.category)) return [];

  const fromStepId = stepIdOf(source);

  return [
    {
      id: `${fromStepId}-${action}`,
      fromStepId,
      toStepId: stepIdOf(target),
      action,
      condition: '',
    },
  ];
}

export function defaultWorkflow(statuses: readonly Status[]): WorkflowDraft {
  const sorted = sortStatuses(statuses);
  const steps: WorkflowDraftStep[] = sorted.map((status, index) => ({
    id: stepIdOf(status),
    statusId: status.id,
    name: status.name,
    instructions: '',
    x: index * WORKFLOW_STEP_SPACING,
    y: 0,
  }));

  return { steps, arrows: DEFAULT_ARROWS.flatMap((arrow) => defaultArrow(sorted, arrow)) };
}

type Placed = Pick<WorkflowStep, 'x' | 'y' | 'position'>;

const byPosition = <T extends Pick<WorkflowStep, 'position'>>(steps: readonly T[]): T[] =>
  [...steps].sort((left, right) => left.position - right.position);

// Where a new step goes: after the last one, on its row.
export function nextStepPlace(steps: readonly Placed[]): Placed {
  const last = byPosition(steps).at(-1);
  if (!last) return { x: 0, y: 0, position: 0 };

  return { x: last.x + WORKFLOW_STEP_SPACING, y: last.y, position: last.position + 1 };
}

export interface TicketAtStep {
  statusId: string;
  stepId?: string | null;
}

// A ticket's own step while it belongs to the ticket's status, else that status's first step.
export function currentStep<T extends Pick<WorkflowStep, 'id' | 'statusId' | 'position'>>(
  ticket: TicketAtStep,
  steps: readonly T[],
): T | undefined {
  const ofStatus = byPosition(steps.filter((step) => step.statusId === ticket.statusId));

  return ofStatus.find((step) => step.id === ticket.stepId) ?? ofStatus[0];
}

// The arrows that leave a step, with the action when one is given, in the person's order. An arrow
// whose target is gone leads nowhere, so it is left out.
export function arrowsFrom(
  steps: readonly Pick<WorkflowStep, 'id'>[],
  arrows: readonly WorkflowArrow[],
  stepId: string,
  action?: WorkflowAction,
): WorkflowArrow[] {
  const known = new Set(steps.map((step) => step.id));
  const leaving = arrows.filter(
    (arrow) =>
      arrow.fromStepId === stepId &&
      known.has(arrow.toStepId) &&
      (action === undefined || arrow.action === action),
  );

  return [...leaving].sort((left, right) => left.position - right.position);
}

export const findStepByName = <T extends Pick<WorkflowStep, 'name'>>(
  steps: readonly T[],
  name: string,
): T | undefined => {
  const wanted = name.trim().toLowerCase();

  return steps.find((step) => step.name.trim().toLowerCase() === wanted);
};

// Step names are unique in a project, but a status may share its name with a step of another
// status: the new step then takes the first free "Name 2", "Name 3"…
export function uniqueStepName(steps: readonly Pick<WorkflowStep, 'name'>[], name: string): string {
  const base = name.trim();
  let candidate = base;
  for (let count = 2; findStepByName(steps, candidate); count += 1) candidate = `${base} ${count}`;

  return candidate;
}
