import { z } from 'zod';
import { claimedReply } from './claimed';
import { ticketKey, toStep } from './fields';
import { defineTool } from './tool';

export const claimTicket = defineTool({
  name: 'claim_ticket',
  description:
    'Claim a specific ticket to work on: takes it along the claim move its workflow step lists (with the default ' +
    'workflow, from To do to In progress; a ticket already in progress stays where it is) and returns it in ' +
    'full like get_ticket, with its attachments and its Step block. Use it when the user names the ticket; ' +
    'otherwise use claim_next_ticket. When the step allows no claim, the tracker says which moves it does allow.',
  input: z.object({ ticket: ticketKey, to: toStep }),
  readOnly: false,
  async handler(client, { ticket, to }) {
    const detail = to ? await client.claimTicket(ticket, { to }) : await client.claimTicket(ticket);

    return claimedReply(client, detail);
  },
});
