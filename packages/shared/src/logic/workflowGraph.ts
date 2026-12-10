import { isDoneCategory, type Status } from '../domain/status';
import {
  WORKFLOW_ACTIONS,
  type WorkflowAction,
  type WorkflowArrow,
  type WorkflowDraft,
  type WorkflowDraftArrow,
  type WorkflowDraftStep,
  type WorkflowStep,
} from '../domain/workflow';
import { resolveStatus, sortStatuses } from './statuses';

// How far apart steps are laid left to right on the canvas.
export const WORKFLOW_STEP_SPACING = 320;

// Ids made from the status ids, which are unique across projects, so the same statuses always
// give the same draft and the server can store it as it is.
const stepIdOf = (status: Pick<Status, 'id'>): string => `step-${status.id}`;

type Targets = Partial<Record<WorkflowAction, Status>>;

// Where each action took a ticket from a status before workflows (architecture §1.2): claim from
// To do to In progress, and in In progress it stays; submit from any status but Done; review from
// Need review. A target that is the status itself is an arrow back to its own step: the action
// writes what it writes and the ticket stays.
function targetsOf(status: Status, statuses: readonly Status[], claimed: Set<string>): Targets {
  const { category } = status;
  if (isDoneCategory(category)) return {};

  const claim = category === 'todo' ? resolveStatus(statuses, 'in_progress') : undefined;
  const resumes = category === 'in_progress' && !claimed.has(status.id);
  const reviews = category === 'in_review';

  return {
    claim: claim ?? (resumes ? status : undefined),
    submit: resolveStatus(statuses, 'in_review'),
    approve: reviews ? resolveStatus(statuses, 'reviewed') : undefined,
    request_changes: reviews ? resolveStatus(statuses, 'todo') : undefined,
  };
}

function arrowsOf(status: Status, targets: Targets): WorkflowDraftArrow[] {
  const fromStepId = stepIdOf(status);

  return WORKFLOW_ACTIONS.flatMap((action) => {
    const target = targets[action];
    // Only a person moves a ticket to Done.
    if (!target || isDoneCategory(target.category)) return [];

    return [
      {
        id: `${fromStepId}-${action}`,
        fromStepId,
        toStepId: stepIdOf(target),
        action,
        condition: '',
      },
    ];
  });
}

// One step per status, laid left to right in status order, and arrows that do exactly what claim,
// submit and review did before workflows, so nothing an agent does changes until the person draws
// their own graph. At most three arrows a step, so 40 steps stay within the 120 arrows.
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
  // Every To do claims into the same status, whose own claim then resumes rather than moves.
  const hasTodo = sorted.some((status) => status.category === 'todo');
  const claimed = new Set(hasTodo ? [resolveStatus(sorted, 'in_progress').id] : []);
  const arrows = sorted.flatMap((status) => arrowsOf(status, targetsOf(status, sorted, claimed)));

  return { steps, arrows };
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
