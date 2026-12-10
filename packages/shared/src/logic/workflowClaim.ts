import type { Priority } from '../domain/priority';
import { isDoneCategory, type Status } from '../domain/status';
import type { WorkflowArrow, WorkflowStep } from '../domain/workflow';
import { pickNextBy } from './workflow';
import { chooseArrow, type ArrowRequest } from './workflowChoice';
import { arrowsFrom, currentStep, findStepByName, type TicketAtStep } from './workflowGraph';
import type { WorkflowGraph } from './workflowText';

export interface ClaimRequest extends Omit<ArrowRequest, 'action'> {
  // claim_next_ticket takes the first claim arrow by position instead of asking for `to`.
  first?: boolean;
}

// A claim that resumes stays at its step, so it takes no arrow.
export type ClaimChoice =
  | { ok: true; arrow: WorkflowArrow | null; from: WorkflowStep; to: WorkflowStep }
  | { ok: false; refusal: string };

const claimsLeaving = (graph: WorkflowGraph, stepId: string): WorkflowArrow[] =>
  arrowsFrom(graph.steps, graph.arrows, stepId, 'claim');

const isClaimTarget = (graph: WorkflowGraph, stepId: string): boolean =>
  graph.arrows.some(
    (arrow) =>
      arrow.action === 'claim' &&
      arrow.toStepId === stepId &&
      graph.steps.some((step) => step.id === arrow.fromStepId),
  );

const namesOtherStep = (to: string | undefined, step: WorkflowStep): boolean =>
  to !== undefined && to.trim() !== '' && findStepByName([step], to) === undefined;

// A claim arrow from a step to itself claims the ticket where it is; only one to another step
// takes it on, which is what claim_next_ticket looks for.
const claimsOnward = (graph: WorkflowGraph, stepId: string): WorkflowArrow[] =>
  claimsLeaving(graph, stepId).filter((arrow) => arrow.toStepId !== stepId);

function firstClaim(graph: WorkflowGraph, from: WorkflowStep): ClaimChoice | null {
  const arrow = claimsOnward(graph, from.id)[0];
  const to = graph.steps.find((step) => step.id === arrow?.toStepId);

  return arrow && to ? { ok: true, arrow, from, to } : null;
}

// Where an agent's claim takes the ticket: along a claim arrow that leaves its step (to itself when
// the claim stays), or nowhere when its step is where a claim arrow leads (a claim that resumes
// work, as on an In progress ticket), else a sentence saying why not and what the agent can do
// instead.
export function chooseClaim(request: ClaimRequest): ClaimChoice {
  const { ticket, graph, to } = request;
  const from = currentStep(ticket, graph.steps);
  const arrowRequest = { ticket, graph, action: 'claim' as const, to };
  if (!from) return chooseArrow(arrowRequest);

  if (claimsLeaving(graph, from.id).length > 0) {
    return (request.first ? firstClaim(graph, from) : null) ?? chooseArrow(arrowRequest);
  }

  if (isClaimTarget(graph, from.id) && !namesOtherStep(to, from)) {
    return { ok: true, arrow: null, from, to: from };
  }

  return chooseArrow(arrowRequest);
}

type StatusKind = Pick<Status, 'id' | 'category'>;

// Leaving Done needs the person's word (architecture §1.2), which a claim never carries, so a Done
// ticket is never claimable whatever arrows the graph has.
const inDone = (ticket: TicketAtStep, statuses: readonly StatusKind[]): boolean => {
  const category = statuses.find((status) => status.id === ticket.statusId)?.category;

  return category !== undefined && isDoneCategory(category);
};

// The steps a claim arrow leaves for another step, worked out once for many tickets.
function claimableTest(graph: WorkflowGraph, statuses: readonly StatusKind[]) {
  const claimable = new Set(
    graph.steps.filter((step) => claimsOnward(graph, step.id).length > 0).map((step) => step.id),
  );

  return (ticket: TicketAtStep): boolean => {
    const from = currentStep(ticket, graph.steps);

    return from !== undefined && claimable.has(from.id) && !inDone(ticket, statuses);
  };
}

// `statuses` is optional so callers from before it still compile; without it Done isn't skipped.
export const canClaimFrom = (
  ticket: TicketAtStep,
  graph: WorkflowGraph,
  statuses: readonly StatusKind[] = [],
): boolean => claimableTest(graph, statuses)(ticket);

interface ClaimableTicket extends TicketAtStep {
  priority: Priority;
  rank: number;
  num: number;
}

// What claim_next_ticket takes: a ticket outside Done whose step a claim arrow leaves for another
// step, in pickNextTicket's order.
export const pickNextClaimable = <T extends ClaimableTicket>(
  tickets: readonly T[],
  graph: WorkflowGraph,
  statuses: readonly StatusKind[] = [],
): T | null => pickNextBy(tickets, claimableTest(graph, statuses));
