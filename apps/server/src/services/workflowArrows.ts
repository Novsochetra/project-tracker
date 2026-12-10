import {
  currentStep,
  type Actor,
  type ArrowChoice,
  type ClaimChoice,
  type TicketAtStep,
  type WorkflowGraph,
  type WorkflowStep,
} from '@tracker/shared';
import type { Db, StatusRow } from '../db/schema';
import { conflict } from '../errors';
import { listArrowRows, listStepRows } from '../repositories/workflowSteps';
import type { UserScope } from '../auth/scope';
import {
  loadTicketScope,
  requireStatusIn,
  requireTicket,
  ticketKeyOf,
  type TicketRef,
  type TicketScope,
} from './lookups';
import { toWorkflowArrow, toWorkflowStep } from './mappers';
import { workflowMoveText, type WorkflowVerb } from './statusEvents';
import type { PlannedChange } from './ticketChanges';
import { enterStatus, eventEntry } from './ticketWrites';

export interface WorkflowScope extends TicketScope {
  graph: WorkflowGraph;
}

export async function loadWorkflowGraph(db: Db, projectId: string): Promise<WorkflowGraph> {
  return {
    steps: (await listStepRows(db, projectId)).map(toWorkflowStep),
    arrows: (await listArrowRows(db, projectId)).map(toWorkflowArrow),
  };
}

// The graph is read in the same transaction as the ticket, after it, so the write's guard on the
// ticket's status and step covers what the arrows were chosen from.
export async function loadWorkflowScope(
  db: Db,
  ref: TicketRef,
  graph?: WorkflowGraph,
): Promise<WorkflowScope> {
  const scope = await loadTicketScope(db, ref);

  return { ...scope, graph: graph ?? (await loadWorkflowGraph(db, ref.project.id)) };
}

export async function requireWorkflowScope(
  db: Db,
  scope: UserScope,
  key: string,
): Promise<WorkflowScope> {
  return loadWorkflowScope(db, await requireTicket(db, scope, key));
}

export const ticketAt = (scope: TicketScope): TicketAtStep & { key: string } => ({
  key: ticketKeyOf(scope),
  statusId: scope.ticket.statusId,
  stepId: scope.ticket.stepId,
});

export interface StepTarget {
  status: StatusRow;
  // Null for the status's first step.
  step: WorkflowStep | null;
}

// Only agents are held to the graph. A person's call follows the arrow when there is one, else goes
// where it went before workflows (`personTarget`, which may still refuse as it did then).
export function followChoice(
  actor: Actor,
  scope: TicketScope,
  choice: ArrowChoice | ClaimChoice,
  personTarget: () => StatusRow,
): StepTarget {
  if (choice.ok) {
    return { status: requireStatusIn(scope.statuses, choice.to.statusId), step: choice.to };
  }

  if (actor.kind === 'agent') throw conflict(choice.refusal);

  return { status: personTarget(), step: null };
}

// Writes the target's status and step. Entering another status puts the ticket at the top of it,
// as every workflow move always has; a move between steps of one status keeps its place.
export async function moveToStep(
  db: Db,
  actor: Actor,
  scope: WorkflowScope,
  move: { target: StepTarget; verb: WorkflowVerb },
): Promise<PlannedChange> {
  const { status, step } = move.target;
  const place = step ? { statusId: status.id, stepId: step.id } : { statusId: status.id };
  if (status.id !== scope.status.id) {
    return {
      changes: { ...(await enterStatus(db, actor, status)), ...place },
      entries: [eventEntry(workflowMoveText(move.verb, status.name))],
    };
  }

  const from = currentStep(scope.ticket, scope.graph.steps);
  const text = step && step.id !== from?.id ? workflowMoveText(move.verb, step.name) : move.verb;

  return { changes: place, entries: [eventEntry(text)] };
}
