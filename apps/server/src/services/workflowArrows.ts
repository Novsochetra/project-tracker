import {
  currentStep,
  findStepByName,
  type Actor,
  type ArrowChoice,
  type ClaimChoice,
  type TicketAtStep,
  type WorkflowGraph,
  type WorkflowStep,
} from '@tracker/shared';
import type { UserScope } from '../auth/scope';
import type { Db, StatusRow } from '../db/schema';
import { conflict, invalidInput } from '../errors';
import { listArrowRows, listStepRows } from '../repositories/workflowSteps';
import { assertMayLeave } from './doneTickets';
import {
  loadTicketScope,
  requireStatusIn,
  requireTicket,
  ticketKeyOf,
  type TicketRef,
  type TicketScope,
} from './lookups';
import { toWorkflowArrow, toWorkflowStep } from './mappers';
import { placeName, workflowMoveText, type WorkflowVerb } from './statusEvents';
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

// Every call reads the ticket, then the statuses, then the graph, in one transaction. The write's
// guard holds it to the status and step the ticket was read at; a graph saved in between is not
// guarded, and the call follows the graph it read.
export async function loadWorkflowScope(db: Db, ref: TicketRef): Promise<WorkflowScope> {
  const scope = await loadTicketScope(db, ref);

  return { ...scope, graph: await loadWorkflowGraph(db, ref.project.id) };
}

export function workflowScopeOf(
  ref: TicketRef,
  statuses: StatusRow[],
  graph: WorkflowGraph,
): WorkflowScope {
  const status = requireStatusIn(statuses, ref.ticket.statusId);

  return { ...ref, statuses, status, graph };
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

export interface Choice {
  choice: ArrowChoice | ClaimChoice;
  to?: string | undefined;
  // Where the call went before workflows; it may still refuse as it did then.
  personTarget: () => StatusRow;
}

// A person's typo in `to` would otherwise send the ticket somewhere they didn't name.
function assertNamesStep(scope: WorkflowScope, to: string | undefined): void {
  if (to === undefined || to.trim() === '' || findStepByName(scope.graph.steps, to)) return;

  throw invalidInput(`No step is named ${to.trim()} in ${scope.project.key}.`);
}

// Only agents are held to the graph. A person's call follows the arrow when there is one, else goes
// where it went before workflows.
export function followChoice(actor: Actor, scope: WorkflowScope, call: Choice): StepTarget {
  const { choice } = call;
  if (choice.ok) {
    return { status: requireStatusIn(scope.statuses, choice.to.statusId), step: choice.to };
  }

  if (actor.kind === 'agent') throw conflict(choice.refusal);

  assertNamesStep(scope, call.to);

  return { status: call.personTarget(), step: null };
}

const stepsIn = (scope: WorkflowScope, status: StatusRow): number =>
  scope.graph.steps.filter((step) => step.statusId === status.id).length;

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
    // Leaving Done needs the person's word, which no claim or review carries, whatever the graph.
    assertMayLeave(actor, scope);
    const name = placeName(status.name, step, stepsIn(scope, status));

    return {
      changes: { ...(await enterStatus(db, actor, status)), ...place },
      entries: [eventEntry(workflowMoveText(move.verb, name))],
    };
  }

  const from = currentStep(scope.ticket, scope.graph.steps);
  const text = step && step.id !== from?.id ? workflowMoveText(move.verb, step.name) : move.verb;

  return { changes: place, entries: [eventEntry(text)] };
}
