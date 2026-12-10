import { REPORT_TEXT_MAX } from '@tracker/shared';
import { z } from 'zod';
import { ticketKey, toStep } from './fields';
import { defineTool } from './tool';

export const submitForReview = defineTool({
  name: 'submit_for_review',
  description:
    'Submit your finished work on a ticket for review. Stores a report on the ticket (summary, files, output, ' +
    'next steps) and takes it along the submit move its Step block lists (with the default workflow, to Need ' +
    'review, where a reviewer picks it up). Call it only after you verified the work: the tests and the build ' +
    "when it is code, otherwise against the ticket and the project's instructions. If you are blocked, use " +
    'add_comment instead and leave the ticket where it is.',
  input: z.object({
    ticket: ticketKey,
    summary: z
      .string()
      .trim()
      .min(1, 'Write a summary of the work.')
      .max(REPORT_TEXT_MAX)
      .describe('What you changed and why, and how you verified it.'),
    files: z
      .string()
      .max(REPORT_TEXT_MAX)
      .optional()
      .describe('Files you created or edited, one per line or comma separated.'),
    output: z
      .string()
      .max(REPORT_TEXT_MAX)
      .optional()
      .describe(
        "Results that aren't code that you attached with attach_file (a draft, a CSV, an image), one per line.",
      ),
    next: z
      .string()
      .max(REPORT_TEXT_MAX)
      .optional()
      .describe('Anything the person still needs to do or decide, or "none".'),
    to: toStep,
  }),
  readOnly: false,
  async handler(client, { ticket, ...report }) {
    const detail = await client.submitForReview(ticket, report);

    return {
      text: `Submitted ${detail.ticket.key} for review. It is now in ${detail.status.name}.`,
      data: detail,
    };
  },
});
