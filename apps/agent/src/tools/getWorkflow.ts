import { z } from 'zod';
import { formatCount } from '../format/text';
import { formatWorkflow, WORKFLOW_INSTRUCTIONS_BUDGET_CHARS } from '../format/workflow';
import { loadWorkflow } from '../workflow/load';
import { projectKey } from './fields';
import { defineTool } from './tool';

const OLDER_TRACKER =
  'This tracker is older than workflows: tickets go To do → In progress → Need review → Reviewed → Done, ' +
  'with claim_ticket, submit_for_review and review_ticket.';

export const getWorkflow = defineTool({
  name: 'get_workflow',
  description:
    "Read a project's whole workflow, for planning ahead: its steps in board order, each with its status, " +
    'its instructions and the moves an agent makes from it (the tool to call, the step it leads to and when ' +
    `to take it). The steps' instructions share ${formatCount(WORKFLOW_INSTRUCTIONS_BUDGET_CHARS)} ` +
    "characters here; get_ticket prints a ticket's own step in full. Only a person edits the workflow.",
  input: z.object({ project: projectKey }),
  readOnly: true,
  async handler(client, { project }) {
    const [workflow, { project: found, statuses }] = await Promise.all([
      loadWorkflow(client, project),
      client.getProject(project),
    ]);
    if (!workflow) return { text: OLDER_TRACKER, data: null };

    return { text: formatWorkflow(workflow, found, statuses), data: workflow };
  },
});
