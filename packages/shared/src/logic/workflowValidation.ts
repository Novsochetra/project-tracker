import { isDoneCategory, type Status } from '../domain/status';
import {
  WORKFLOW_ACTIONS,
  WORKFLOW_ARROWS_MAX,
  WORKFLOW_CONDITION_MAX,
  WORKFLOW_STEP_INSTRUCTIONS_MAX,
  WORKFLOW_STEP_NAME_MAX,
  WORKFLOW_STEPS_MAX,
  type WorkflowDraft,
  type WorkflowDraftArrow,
  type WorkflowDraftStep,
  type WorkflowProblem,
} from '../domain/workflow';
import { actionWord } from './workflowText';

type StatusOf = (statusId: string) => Pick<Status, 'name' | 'category'> | undefined;

const formatted = (count: number): string => count.toLocaleString('en-US');

function limitProblem(draft: WorkflowDraft): WorkflowProblem | null {
  if (draft.steps.length > WORKFLOW_STEPS_MAX) {
    return { message: `A workflow can have up to ${WORKFLOW_STEPS_MAX} steps.` };
  }

  if (draft.arrows.length > WORKFLOW_ARROWS_MAX) {
    return { message: `A workflow can have up to ${WORKFLOW_ARROWS_MAX} arrows.` };
  }

  return null;
}

function stepProblem(step: WorkflowDraftStep, statusOf: StatusOf): string | null {
  const name = step.name.trim();
  if (!name) return 'Give every step a name.';

  if (name.length > WORKFLOW_STEP_NAME_MAX) {
    return `A step's name can be up to ${WORKFLOW_STEP_NAME_MAX} characters.`;
  }

  if (!statusOf(step.statusId)) {
    return `${name} has a status this project doesn't have: pick one of its statuses.`;
  }

  if (step.instructions.trim().length > WORKFLOW_STEP_INSTRUCTIONS_MAX) {
    return `A step's instructions can be up to ${formatted(WORKFLOW_STEP_INSTRUCTIONS_MAX)} characters.`;
  }

  return null;
}

function stepsProblem(steps: readonly WorkflowDraftStep[], statusOf: StatusOf) {
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const step of steps) {
    const message = stepProblem(step, statusOf);
    if (message) return { message, stepId: step.id };

    const name = step.name.trim();
    if (ids.has(step.id)) return { message: `Two steps have the same id.`, stepId: step.id };

    if (names.has(name.toLowerCase())) {
      return { message: `Two steps are named ${name}: give each its own name.`, stepId: step.id };
    }

    ids.add(step.id);
    names.add(name.toLowerCase());
  }

  return null;
}

interface ArrowContext {
  stepOf: (stepId: string) => WorkflowDraftStep | undefined;
  statusOf: StatusOf;
}

const isDoneStep = (step: WorkflowDraftStep, { statusOf }: ArrowContext): boolean => {
  const category = statusOf(step.statusId)?.category;

  return category !== undefined && isDoneCategory(category);
};

// Only a person moves a ticket to Done, and only their word takes it out (architecture §1.2).
function arrowProblem(arrow: WorkflowDraftArrow, context: ArrowContext): string | null {
  const from = context.stepOf(arrow.fromStepId);
  const to = context.stepOf(arrow.toStepId);
  if (!from || !to) return "An arrow starts or ends at a step that isn't in the workflow.";

  if (!WORKFLOW_ACTIONS.includes(arrow.action)) return 'An arrow has an action the tracker lacks.';

  if (from.id === to.id) return `An arrow can't lead from ${from.name.trim()} back to itself.`;

  if (isDoneStep(to, context)) {
    return `No arrow can lead into ${to.name.trim()}: only a person moves a ticket to Done.`;
  }

  if (isDoneStep(from, context)) {
    return `No arrow can lead out of ${from.name.trim()}: only a person takes a ticket out of Done.`;
  }

  if (arrow.condition.trim().length > WORKFLOW_CONDITION_MAX) {
    return `A condition can be up to ${WORKFLOW_CONDITION_MAX} characters.`;
  }

  return null;
}

const arrowKey = (arrow: WorkflowDraftArrow): string =>
  JSON.stringify([arrow.fromStepId, arrow.toStepId, arrow.action]);

function arrowsProblem(arrows: readonly WorkflowDraftArrow[], context: ArrowContext) {
  const ids = new Set<string>();
  const keys = new Set<string>();
  for (const arrow of arrows) {
    const message = arrowProblem(arrow, context);
    if (message) return { message, arrowId: arrow.id };

    if (ids.has(arrow.id)) return { message: 'Two arrows have the same id.', arrowId: arrow.id };

    if (keys.has(arrowKey(arrow))) {
      const from = context.stepOf(arrow.fromStepId)?.name.trim();
      const to = context.stepOf(arrow.toStepId)?.name.trim();
      const message = `Two ${actionWord(arrow.action)} arrows lead from ${from} to ${to}: keep one.`;

      return { message, arrowId: arrow.id };
    }

    ids.add(arrow.id);
    keys.add(arrowKey(arrow));
  }

  return null;
}

// The first thing that keeps a workflow from being saved, in plain words the app shows on the step
// or arrow it concerns and the API answers with; null when it can be saved.
export function validateWorkflow(
  draft: WorkflowDraft,
  statuses: readonly Pick<Status, 'id' | 'name' | 'category'>[],
): WorkflowProblem | null {
  const statusById = new Map(statuses.map((status) => [status.id, status]));
  const statusOf: StatusOf = (statusId) => statusById.get(statusId);
  const stepById = new Map(draft.steps.map((step) => [step.id, step]));
  const context = { stepOf: (stepId: string) => stepById.get(stepId), statusOf };

  return (
    limitProblem(draft) ??
    stepsProblem(draft.steps, statusOf) ??
    arrowsProblem(draft.arrows, context)
  );
}
