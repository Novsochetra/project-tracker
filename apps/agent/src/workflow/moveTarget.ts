import {
  currentStep,
  findStatusByName,
  findStepByName,
  type Status,
  type WorkflowGraph,
  type WorkflowStep,
} from '@tracker/shared';
import { ToolError } from '../errors';
import { stepsInStatusOrder } from '../format/workflow';
import { statusByName } from '../tools/statusByName';

export interface MoveTarget {
  status: Status;
  // Null from a tracker older than workflows, where a ticket has only a status.
  step: WorkflowStep | null;
}

const quoted = (names: readonly string[]): string => names.map((name) => `"${name}"`).join(', ');

function noStep(name: string, graph: WorkflowGraph, statuses: readonly Status[]): ToolError {
  const steps = quoted(stepsInStatusOrder(graph.steps, statuses).map((step) => step.name));

  return new ToolError(
    `There is no step or status named "${name.trim()}". Steps: ${steps}. get_workflow shows them with their statuses.`,
  );
}

// The workflow and the ticket are read apart, so a status deleted in between can leave a step
// without one.
function statusOfStep(step: WorkflowStep, statuses: readonly Status[]): Status {
  const status = statuses.find((candidate) => candidate.id === step.statusId);
  if (status) return status;

  throw new ToolError(
    `The step "${step.name}" is in a status the project no longer has: the workflow changed while the ticket was read. Try the move again.`,
  );
}

const firstStepOf = (status: Status, graph: WorkflowGraph): WorkflowStep | null =>
  currentStep({ statusId: status.id }, graph.steps) ?? null;

// A step by its name, else a status by its name at its first step, so the default workflow's step
// names, which are the statuses', work either way.
export function stepTarget(
  name: string,
  statuses: readonly Status[],
  graph: WorkflowGraph | null,
): MoveTarget {
  if (!graph) return { status: statusByName(statuses, name), step: null };

  const step = findStepByName(graph.steps, name);
  if (step) return { status: statusOfStep(step, statuses), step };

  const status = findStatusByName(statuses, name);
  if (!status) throw noStep(name, graph, statuses);

  return { status, step: firstStepOf(status, graph) };
}

export const MOVE_NEEDS_TARGET = 'Pass a status or a step to move the ticket to.';

export interface MoveRequest {
  status?: string | undefined;
  step?: string | undefined;
}

export function moveTarget(
  request: MoveRequest,
  statuses: readonly Status[],
  graph: WorkflowGraph | null,
): MoveTarget {
  const status = request.status === undefined ? undefined : statusByName(statuses, request.status);
  if (request.step === undefined) {
    if (status) return { status, step: null };

    throw new ToolError(MOVE_NEEDS_TARGET);
  }

  const target = stepTarget(request.step, statuses, graph);
  if (status && status.id !== target.status.id) {
    throw new ToolError(
      `The step "${request.step.trim()}" is in ${target.status.name}, not ${status.name}. Pass the step alone.`,
    );
  }

  return target;
}

export const targetName = ({ status, step }: MoveTarget): string =>
  !step || step.name === status.name ? status.name : `${step.name} (${status.name})`;
