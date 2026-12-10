import { addComment } from '../tools/addComment';
import { attachFile } from '../tools/attachFile';
import { claimNextTicket } from '../tools/claimNextTicket';
import { claimTicket } from '../tools/claimTicket';
import { createLabel } from '../tools/createLabel';
import { createTicket } from '../tools/createTicket';
import { TICKET_KEY } from '../tools/fields';
import { getTicket } from '../tools/getTicket';
import { getWorkflow } from '../tools/getWorkflow';
import { listProjects } from '../tools/listProjects';
import { listStatuses } from '../tools/listStatuses';
import { listTickets } from '../tools/listTickets';
import { moveTicket } from '../tools/moveTicket';
import { reviewTicket } from '../tools/reviewTicket';
import { submitForReview } from '../tools/submitForReview';
import type { Tool } from '../tools/tool';
import { updateTicket } from '../tools/updateTicket';
import type { CommandOption, CommandValues } from './options';
import { UsageError } from './usageError';

export interface Plan {
  tool: Tool;
  input: Record<string, unknown>;
}

export interface Command {
  name: string;
  usage: string;
  summary: string;
  args: readonly string[];
  // A word that must follow the command's name, as in "label create".
  subcommand?: string;
  // The last argument takes every remaining word, so multi-word names need no quotes.
  rest?: boolean;
  options: readonly CommandOption[];
  required?: readonly CommandOption[];
  plan(args: readonly string[], options: CommandValues): Plan;
}

// Only a ticket's step has moves to choose from; claim_next_ticket takes the first.
const CLAIM_TO_NEEDS_KEY = '--to needs a ticket key: claim MOB-3 --to STEP';

const toNumber = (value: string | undefined): number | undefined =>
  value === undefined ? undefined : Number(value);

function withLabels(values: CommandValues): Record<string, unknown> {
  const { label, 'create-labels': createLabels, ...options } = values;
  const creating = createLabels ? { create_missing_labels: true } : {};
  if (label === undefined) return { ...options, ...creating };
  const labels = label.split(',').map((name) => name.trim());

  return { ...options, ...creating, labels: labels.filter((name) => name !== '') };
}

export const COMMANDS: readonly Command[] = [
  {
    name: 'projects',
    usage: 'projects',
    summary: 'List projects with their keys and ticket counts.',
    args: [],
    options: [],
    plan: () => ({ tool: listProjects, input: {} }),
  },
  {
    name: 'statuses',
    usage: 'statuses <PROJECT>',
    summary: "List a project's statuses and their categories.",
    args: ['PROJECT'],
    options: [],
    plan: ([project]) => ({ tool: listStatuses, input: { project } }),
  },
  {
    name: 'workflow',
    usage: 'workflow <PROJECT>',
    summary: "Show a project's workflow: its steps, their instructions and the moves from each.",
    args: ['PROJECT'],
    options: [],
    plan: ([project]) => ({ tool: getWorkflow, input: { project } }),
  },
  {
    name: 'tickets',
    usage:
      'tickets <PROJECT> [--status NAME] [--category CAT] [--label NAME] [--query Q] [--reviewable]',
    summary:
      "List a project's tickets, optionally filtered. --reviewable lists the work waiting for review.",
    args: ['PROJECT'],
    options: ['status', 'category', 'label', 'query', 'reviewable'],
    plan: ([project], options) => ({ tool: listTickets, input: { project, ...options } }),
  },
  {
    name: 'show',
    usage: 'show <KEY>',
    summary: 'Show a ticket in full: activity, text files inline, links to videos and PDFs.',
    args: ['KEY'],
    options: [],
    plan: ([ticket]) => ({ tool: getTicket, input: { ticket } }),
  },
  {
    name: 'create',
    usage:
      'create <PROJECT> --title T [--description D] [--priority high|medium|low] [--status NAME] [--label "A, B"] [--create-labels]',
    summary: 'Create a ticket. --create-labels makes the labels the project lacks first.',
    args: ['PROJECT'],
    options: ['title', 'description', 'priority', 'status', 'label', 'create-labels'],
    required: ['title'],
    plan: ([project], options) => ({
      tool: createTicket,
      input: { project, ...withLabels(options) },
    }),
  },
  {
    name: 'update',
    usage:
      'update <KEY> [--title T] [--description D] [--priority P] [--assignee NAME] [--due YYYY-MM-DD] [--label "A, B"] [--create-labels]',
    summary:
      'Edit ticket fields. An empty --assignee, --due or --label clears it. --create-labels makes the labels the project lacks first.',
    args: ['KEY'],
    options: ['title', 'description', 'priority', 'assignee', 'due', 'label', 'create-labels'],
    plan: ([ticket], options) => ({
      tool: updateTicket,
      input: { ticket, ...withLabels(options) },
    }),
  },
  {
    name: 'label',
    usage: 'label create <PROJECT> <NAME…>',
    summary:
      'Make a label by its name, or get the one the project has. Only the User sets its color, template and instructions.',
    subcommand: 'create',
    args: ['PROJECT', 'NAME'],
    rest: true,
    options: [],
    plan: ([project, ...name]) => ({
      tool: createLabel,
      input: { project, name: name.join(' ') },
    }),
  },
  {
    name: 'move',
    usage: 'move <KEY> [STATUS NAME…] [--step NAME] [--reopen]',
    summary:
      "Move a ticket to a status, or to a workflow step with --step (not Done: only a person does that), when the person asks or the step's instructions say so. --reopen takes a ticket out of Done, only when the person told you to.",
    args: ['KEY'],
    rest: true,
    options: ['step', 'reopen'],
    plan: ([ticket, ...status], options) => ({
      tool: moveTicket,
      input: { ticket, ...(status.length > 0 ? { status: status.join(' ') } : {}), ...options },
    }),
  },
  {
    name: 'comment',
    usage: 'comment <KEY> <TEXT…>',
    summary: 'Add a comment to a ticket.',
    args: ['KEY', 'TEXT'],
    rest: true,
    options: [],
    plan: ([ticket, ...text]) => ({ tool: addComment, input: { ticket, text: text.join(' ') } }),
  },
  {
    name: 'attach',
    usage: 'attach <KEY> <FILE…> [--comment TEXT]',
    summary:
      'Attach files from this folder or a temp folder to a ticket, or to a new comment with --comment.',
    args: ['KEY', 'FILE'],
    rest: true,
    options: ['comment'],
    plan: ([ticket, ...paths], options) => ({
      tool: attachFile,
      input: { ticket, paths, ...options },
    }),
  },
  {
    name: 'claim',
    usage: 'claim <PROJECT|KEY> [--to STEP]',
    summary:
      'Claim the next ticket waiting in a project, or one ticket, along its claim move. --to names the step when a ticket lists several.',
    args: ['PROJECT|KEY'],
    options: ['to'],
    plan: ([target = ''], { to }) => {
      if (TICKET_KEY.test(target.trim())) {
        return { tool: claimTicket, input: { ticket: target, to } };
      }

      if (to !== undefined) {
        throw new UsageError(CLAIM_TO_NEEDS_KEY, 'claim <PROJECT|KEY> [--to STEP]');
      }

      return { tool: claimNextTicket, input: { project: target } };
    },
  },
  {
    name: 'submit',
    usage: 'submit <KEY> --summary S [--files F] [--output O] [--next N] [--to STEP]',
    summary:
      'Submit finished work for review along its submit move. --to names the step when the ticket lists several.',
    args: ['KEY'],
    options: ['summary', 'files', 'output', 'next', 'to'],
    required: ['summary'],
    plan: ([ticket], options) => ({ tool: submitForReview, input: { ticket, ...options } }),
  },
  {
    name: 'review',
    usage: 'review <KEY> --verdict approved|changes_requested --rating 1-5 --summary S [--to STEP]',
    summary:
      "Review a ticket waiting for review along the verdict's move. --to names the step when the ticket lists several.",
    args: ['KEY'],
    options: ['verdict', 'rating', 'summary', 'to'],
    required: ['verdict', 'rating', 'summary'],
    plan: ([ticket], options) => ({
      tool: reviewTicket,
      input: { ticket, ...options, rating: toNumber(options.rating) },
    }),
  },
];

export const findCommand = (name: string): Command | undefined =>
  COMMANDS.find((command) => command.name === name);
