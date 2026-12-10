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
  const stepStatus = step && statuses.find((status) => status.id === step.statusId);
  if (step && stepStatus) return { status: stepStatus, step };

  const status = findStatusByName(statuses, name);
  if (!status) throw noStep(name, graph, statuses);

  return { status, step: firstStepOf(status, graph) };
}

export const MOVE_NEEDS_TARGET = 'Pass a status or a step to move the ticket to.';

export interface MoveRequest {
  status?: string | undefined;
  step?: string | undefined;
}

// What move_ticket was asked for: a status as before, a step, or both when they agree.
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
