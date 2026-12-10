import { currentStep, isDoneCategory, type TicketDetail, type Workflow } from '@tracker/shared';
import { z } from 'zod';
import { ToolError } from '../errors';
import { loadWorkflow } from '../workflow/load';
import { MOVE_NEEDS_TARGET, moveTarget, targetName, type MoveTarget } from '../workflow/moveTarget';
import { statusName, stepName, ticketKey } from './fields';
import { defineTool } from './tool';

// Workers and reviewers both reach for Done at the end of their part; point each at the step that is theirs.
function doneRefusal({ ticket, status }: TicketDetail, target: string): string {
  if (isDoneCategory(status.category)) {
    return `${ticket.key} is already in ${status.name}.`;
  }

  if (status.category === 'reviewed') {
    return `${ticket.key} is in ${status.name}, waiting for a person to move it to ${target}.`;
  }

  const next =
    status.category === 'in_review'
      ? 'To finish a review, use review_ticket.'
      : 'When the work is finished, use submit_for_review.';

  return `Only a person can move a ticket to ${target}. ${next}`;
}

function isThere({ ticket }: TicketDetail, target: MoveTarget, workflow: Workflow | null): boolean {
  if (target.status.id !== ticket.statusId) return false;

  return !target.step || !workflow || currentStep(ticket, workflow.steps)?.id === target.step.id;
}

const needsWorkflow = (input: { step?: string | undefined }): boolean => input.step !== undefined;

export const moveTicket = defineTool({
  name: 'move_ticket',
  description:
    'Move a ticket to another status by name (case-insensitive, e.g. "In progress"), or to a step of the ' +
    "project's workflow by its name (a status name works as a step: the status's first step). A ticket that changes status goes to the " +
    "top of that status. Move a ticket only when the person asks you to or the Step block's instructions say " +
    'so; to work through the workflow use claim_ticket, submit_for_review and review_ticket, which follow its ' +
    'moves and also record reports and reviews. Agents cannot move tickets to a Done status: only a person ' +
    'does that. A ticket in a Done status moves out only with reopen, when the person told you to.',
  input: z
    .object({
      ticket: ticketKey,
      status: statusName.optional(),
      step: stepName
        .optional()
        .describe(
          'Step name, case-insensitive, e.g. "Write tests". get_workflow shows every step and its status.',
        ),
      reopen: z
        .boolean()
        .optional()
        .describe('Set true only when the person told you to move this Done ticket out of Done.'),
    })
    .refine((input) => input.status !== undefined || input.step !== undefined, {
      message: MOVE_NEEDS_TARGET,
    }),
  readOnly: false,
  async handler(client, input) {
    const detail = await client.getTicket(input.ticket);
    const workflow = needsWorkflow(input) ? await loadWorkflow(client, detail.project.key) : null;
    const target = moveTarget(input, detail.statuses, workflow);
    const name = targetName(target);
    // The server refuses this too; checking here keeps the rule whichever route the server guards.
    if (isDoneCategory(target.status.category)) {
      throw new ToolError(doneRefusal(detail, target.status.name));
    }

    if (isThere(detail, target, workflow)) {
      return { text: `${detail.ticket.key} is already in ${name}.`, data: detail.ticket };
    }

    const ticket = await client.updateTicket(detail.ticket.key, {
      statusId: target.status.id,
      ...(target.step ? { stepId: target.step.id } : {}),
      reopen: input.reopen,
    });

    return { text: `Moved ${ticket.key} to ${name}.`, data: ticket };
  },
});
