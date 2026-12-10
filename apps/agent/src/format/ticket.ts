import {
  attachmentKind,
  instructionsBlock,
  labelNames,
  labelsOf,
  PRIORITY_LABELS,
  type TicketDetail,
} from '@tracker/shared';
import { formatActivity } from './activity';
import {
  formatAttachments,
  NO_FILE_CONTENT,
  ticketFiles,
  TOKEN_NOTE,
  type FileView,
} from './attachments';
import { SEP } from './text';

// The description at its limit (50,000), the text files' budget (40,000), the old descriptions'
// (20,000) and the Step block's (6,000), with room for the lines around them, tested with 20 kept
// edits. Each further kept edit adds one short line, and instructions, comments, reports and reviews
// come on top (PT-294).
export const TICKET_TEXT_BOUND_CHARS = 120_000;

const ticketLabels = ({ ticket, labels }: TicketDetail) => labelsOf(labels ?? [], ticket.labelIds);

function fieldsLine(detail: TicketDetail): string {
  const { ticket, status } = detail;
  const fields = [
    `Status: ${status.name} (${status.category})`,
    `Priority: ${PRIORITY_LABELS[ticket.priority]}`,
    `Assignee: ${ticket.assignee || 'Unassigned'}`,
    `Due: ${ticket.due || 'None'}`,
  ];
  const names = labelNames(ticketLabels(detail));
  if (names) fields.push(`Labels: ${names}`);

  return fields.join(SEP);
}

function projectLine({ project }: TicketDetail): string {
  const parts = [`Project: ${project.name} (${project.key})`];
  if (project.repo) parts.push(`Repository: ${project.repo}`);

  return parts.join(SEP);
}

// Checked on the finished text, so the note follows wherever a link was printed.
const showsLink = (text: string, detail: TicketDetail, view: FileView): boolean =>
  ticketFiles(detail).some(
    (file) => attachmentKind(file.mimeType) !== 'image' && text.includes(view.fileUrl(file)),
  );

// `step`: the ticket's Step block (format/step.ts), after the instructions it adds to.
export function formatTicket(
  detail: TicketDetail,
  view: FileView = NO_FILE_CONTENT,
  step: readonly string[] = [],
): string {
  const { ticket } = detail;
  const files = detail.attachments.filter((file) => file.activityId === null);
  const sections = [
    [`# ${ticket.key}: ${ticket.title || 'Untitled'}`, fieldsLine(detail), projectLine(detail)],
    instructionsBlock(detail.project, '##', ticketLabels(detail)),
    step,
    ['## Description', ticket.description.trim() || '(No description.)'],
  ].filter((lines) => lines.length > 0);
  if (files.length > 0) sections.push(['## Attachments', ...formatAttachments(files, view)]);
  sections.push(['## Activity (oldest first)', formatActivity(detail.activity, view)]);
  const text = sections.map((lines) => lines.join('\n')).join('\n\n');

  return view.usesToken && showsLink(text, detail, view) ? `${text}\n\n${TOKEN_NOTE}` : text;
}
