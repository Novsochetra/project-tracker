import { currentStep, type TicketAtStep, type WorkflowStep } from '@tracker/shared';

// The step a ticket is at, named only where its status holds more than one: with one, the status
// already says it.
export function ticketStepName(
  ticket: TicketAtStep,
  steps: readonly WorkflowStep[] | undefined,
): string | null {
  if (!steps) return null;

  const ofStatus = steps.filter((step) => step.statusId === ticket.statusId);
  if (ofStatus.length < 2) return null;

  return currentStep(ticket, steps)?.name.trim() || null;
}
