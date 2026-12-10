import { AGENT_LABELS_MAX, findLabelByName } from '@tracker/shared';
import { z } from 'zod';
import { labelName, projectKey } from './fields';
import { defineTool } from './tool';

export const createLabel = defineTool({
  name: 'create_label',
  description:
    'Make a label in a project by its name, for tickets to carry (the release a ticket ships in, ' +
    'such as "v1.4"). Use a label the project has when one fits (get_ticket and list_tickets ' +
    'show them), and make one only when the ticket really needs a new one. A name the project ' +
    'already has, in any case, gives that label instead, so a retry is safe. ' +
    'You set only the name: the tracker picks its color, and only the User sets ' +
    `a label's template and instructions. Agents make at most ${AGENT_LABELS_MAX} labels per ` +
    'project; past that, ask the User. To put labels on a ticket as you create or edit it, ' +
    'create_ticket and update_ticket take create_missing_labels instead.',
  input: z.object({
    project: projectKey,
    name: labelName.describe('The new label\'s name, e.g. "v1.4".'),
  }),
  readOnly: false,
  async handler(client, { project, name }) {
    const { labels } = await client.getProject(project);
    const existing = findLabelByName(labels ?? [], name);
    if (existing) {
      return { text: `${project} already has the label "${existing.name}".`, data: existing };
    }

    const label = await client.createLabel(project, { name });

    return { text: `Made the label "${label.name}" in ${project}.`, data: label };
  },
});
