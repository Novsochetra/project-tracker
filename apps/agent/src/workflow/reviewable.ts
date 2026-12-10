import {
  arrowsFrom,
  currentStep,
  type Status,
  type TicketAtStep,
  type WorkflowArrow,
  type WorkflowGraph,
} from '@tracker/shared';

const isReviewArrow = ({ action }: WorkflowArrow): boolean =>
  action === 'approve' || action === 'request_changes';

export function isReviewable(ticket: TicketAtStep, graph: WorkflowGraph): boolean {
  const step = currentStep(ticket, graph.steps);
  if (!step) return false;

  return arrowsFrom(graph.steps, graph.arrows, step.id).some(isReviewArrow);
}

// What review_ticket can take: a ticket whose step an approve or request-changes arrow leaves. A
// tracker older than workflows reviews what is in an in_review status, as it always did.
export function reviewableTickets<T extends TicketAtStep>(
  tickets: readonly T[],
  graph: WorkflowGraph | null,
  statuses: readonly Status[],
): T[] {
  if (graph) return tickets.filter((ticket) => isReviewable(ticket, graph));

  const inReview = new Set(
    statuses.filter((status) => status.category === 'in_review').map((status) => status.id),
  );

  return tickets.filter((ticket) => inReview.has(ticket.statusId));
}
