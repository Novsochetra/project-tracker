import {
  LABEL_NAME_MAX,
  PRIORITIES,
  REVIEW_VERDICTS,
  STATUS_CATEGORIES,
  TICKET_DESCRIPTION_MAX,
  TICKET_LABELS_MAX,
  TICKET_TITLE_MAX,
  TOO_MANY_LABELS,
  WORKFLOW_STEP_NAME_MAX,
} from '@tracker/shared';
import { z } from 'zod';

export const TICKET_KEY = /^[A-Za-z0-9]+-\d+$/;

export const projectKey = z
  .string()
  .trim()
  .min(1, 'Pass a project key like MOB.')
  .toUpperCase()
  .describe('Project key (the ticket prefix), e.g. "MOB". list_projects shows every key.');

export const ticketKey = z
  .string()
  .trim()
  .regex(TICKET_KEY, 'Use a ticket key like MOB-3.')
  .toUpperCase()
  .describe('Ticket key, e.g. "MOB-3".');

export const statusName = z
  .string()
  .trim()
  .min(1, 'Pass a status name like "In progress".')
  .describe('Status name, case-insensitive, e.g. "In progress". list_statuses shows every name.');

export const labelName = z
  .string()
  .trim()
  .min(1, 'Pass a label name like "Bug".')
  .max(LABEL_NAME_MAX, `A label name can be up to ${LABEL_NAME_MAX} characters.`)
  .describe('Label name, case-insensitive, e.g. "Bug". get_ticket and list_tickets show them.');

const LABEL_NAMES =
  'Label names, case-insensitive, e.g. ["Bug"]. They must be the project\'s own labels, ' +
  'unless create_missing_labels is true.';

export const labelNames = z.array(labelName).describe(LABEL_NAMES);

// An edit may keep more on a ticket from before the cap; the tracker checks those.
export const newTicketLabelNames = z
  .array(labelName)
  .max(TICKET_LABELS_MAX, TOO_MANY_LABELS)
  .describe(LABEL_NAMES);

export const createMissingLabels = z
  .boolean()
  .optional()
  .describe(
    'Make the labels the project lacks first, with their name only, instead of failing (default false). ' +
      'Only for a label the ticket really needs, such as the release it ships in.',
  );

export const category = z
  .enum(STATUS_CATEGORIES)
  .describe('Status category: todo, in_progress, in_review, reviewed or done.');

export const priority = z.enum(PRIORITIES).describe('Priority: high, medium or low.');

export const title = z.string().trim().min(1, 'The title cannot be empty.').max(TICKET_TITLE_MAX);

export const description = z.string().max(TICKET_DESCRIPTION_MAX);

export const verdict = z.enum(REVIEW_VERDICTS).describe('"approved" or "changes_requested".');

const RATING_ERROR = 'Rating must be a whole number from 1 to 5.';

export const rating = z
  .number({ error: RATING_ERROR })
  .int(RATING_ERROR)
  .min(1, RATING_ERROR)
  .max(5, RATING_ERROR);

const stepText = z
  .string()
  .trim()
  .max(WORKFLOW_STEP_NAME_MAX, `A step's name can be up to ${WORKFLOW_STEP_NAME_MAX} characters.`);

export const stepName = stepText.min(1, 'Pass a step name like "Write tests".');

// No minimum: the API takes an empty name as none.
export const toStep = stepText
  .optional()
  .describe(
    'The step to go to, by name (case-insensitive). Only when the ticket lists several moves of this ' +
      'kind: its Step block then names each with to: "…". Leave it out otherwise.',
  );
