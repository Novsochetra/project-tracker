import { TICKET_SEARCH_MAX } from '@tracker/shared';
import { z } from 'zod';
import { formatTicketList } from '../format/tickets';
import { loadWorkflow } from '../workflow/load';
import { reviewableTickets } from '../workflow/reviewable';
import { category, labelName, projectKey, statusName } from './fields';
import { labelsByName } from './labelsByName';
import { statusByName } from './statusByName';
import { defineTool } from './tool';

export const listTickets = defineTool({
  name: 'list_tickets',
  description:
    "List a project's tickets, one line each: key · status · priority · title · labels · @assignee · due date. " +
    'Filter by status name, by status category, by label name, by a search query matched against titles and ' +
    'keys, or with reviewable: true for the work waiting for review (tickets at a workflow step that an ' +
    'approve or request-changes move leaves). Use get_ticket to read a ticket in full.',
  input: z.object({
    project: projectKey,
    status: statusName.optional(),
    category: category.optional(),
    label: labelName.optional(),
    query: z
      .string()
      .trim()
      .max(TICKET_SEARCH_MAX)
      .optional()
      .describe('Search text matched against ticket titles and keys.'),
    reviewable: z
      .boolean()
      .optional()
      .describe(
        'Set true to list only the tickets review_ticket can take: the work waiting for review.',
      ),
  }),
  readOnly: true,
  async handler(client, input) {
    const { statuses, labels } = await client.getProject(input.project);
    const status = input.status === undefined ? undefined : statusByName(statuses, input.status);
    const [label] = input.label === undefined ? [] : labelsByName(labels, [input.label]);
    const [listed, workflow] = await Promise.all([
      client.listTickets(input.project, {
        status: status?.name,
        category: input.category,
        label: label?.name,
        q: input.query,
      }),
      input.reviewable ? loadWorkflow(client, input.project) : null,
    ]);
    const tickets = input.reviewable ? reviewableTickets(listed, workflow, statuses) : listed;

    return { text: formatTicketList(tickets, statuses, labels), data: tickets };
  },
});
