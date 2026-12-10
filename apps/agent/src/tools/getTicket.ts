import { z } from 'zod';
import { MAX_TEXT_CHARS, TEXT_BUDGET_CHARS } from '../format/attachments';
import { OLD_DESCRIPTIONS_BUDGET_CHARS } from '../format/oldDescriptions';
import { formatCount } from '../format/text';
import { ticketKey } from './fields';
import { ticketReply } from './ticketReply';
import { defineTool } from './tool';

export const getTicket = defineTool({
  name: 'get_ticket',
  description:
    'Read one ticket in full: title, key, status, priority, assignee, due date, description, attachments, ' +
    'then the whole activity oldest first with author names (events, comments, work reports and reviews ' +
    'with verdict and rating). Up to 4 image attachments are returned as images so you can see screenshots. ' +
    `Text files (txt, log, md, csv, json) are shown inline, up to ${formatCount(MAX_TEXT_CHARS)} ` +
    `characters each and ${formatCount(TEXT_BUDGET_CHARS)} in all. Videos and PDFs, and text that was cut or ` +
    'left out, are listed with a download URL; when the agent uses an API token, downloads need it as ' +
    '"Authorization: Bearer <token>". The old descriptions that agent edits replaced share ' +
    `${formatCount(OLD_DESCRIPTIONS_BUDGET_CHARS)} characters, the newest first; the rest are noted as kept ` +
    "in the app. After the project's and labels' instructions comes the Step block: the ticket's step in the " +
    "project's workflow, that step's instructions and the moves an agent can make from there, each with its " +
    'tool. Read the ticket like this before you work on it or review it.',
  input: z.object({ ticket: ticketKey }),
  readOnly: true,
  async handler(client, { ticket }) {
    return ticketReply(client, await client.getTicket(ticket));
  },
});
