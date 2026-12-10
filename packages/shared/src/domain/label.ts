// Plain numbers as well as in the API's schemas, so the web app reads them without loading zod.
export const LABEL_NAME_MAX = 40;
export const LABEL_TEMPLATE_MAX = 20_000;
// Ten labels of 4,000 keep what an agent reads of one ticket bounded (PT-220).
export const LABEL_INSTRUCTIONS_MAX = 4_000;
export const TICKET_LABELS_MAX = 10;
// Labels agents made, per project: enough for a release label a week for a year, while a loop or a
// prompt hidden in a ticket can't fill the person's lists.
export const AGENT_LABELS_MAX = 50;

export interface Label {
  id: string;
  projectId: string;
  name: string;
  color: string;
  // Fills an empty description when a person picks the label for a new ticket.
  template: string;
  // For agents, after the project's instructions, on every ticket with the label.
  instructions: string;
  position: number;
  createdAt: number;
  // The agent that made it, by its actor name; '' when a person made it.
  createdByAgent: string;
}
