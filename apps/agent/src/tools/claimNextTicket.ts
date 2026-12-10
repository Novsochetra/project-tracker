import { z } from 'zod';
import { claimedReply } from './claimed';
import { projectKey } from './fields';
import { defineTool } from './tool';

export const claimNextTicket = defineTool({
  name: 'claim_next_ticket',
  description:
    'Claim the next ticket to work on in a project: the highest-priority ticket (then manual order, then ' +
    'oldest) at a workflow step that a claim move leaves, which with the default workflow is a To do ticket. ' +
    'Claiming takes it along that move (to In progress by default) and returns it in full like get_ticket, ' +
    "with its attachments and its Step block: the step's instructions and the moves from there. If a " +
    'reviewer sent the ticket back, its last review says what to fix. Returns a message when nothing is waiting.',
  input: z.object({ project: projectKey }),
  readOnly: false,
  async handler(client, { project }) {
    const detail = await client.claimNext(project);
    if (!detail) {
      return {
        text: `No tickets to claim in ${project}: no ticket is at a step that a claim move leads on from.`,
        data: null,
      };
    }

    return claimedReply(client, detail);
  },
});
