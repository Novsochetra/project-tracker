import { TICKET_LABELS_MAX, TOO_MANY_LABELS, type Actor } from '@tracker/shared';
import type { LabelRow } from '../db/labelTables';
import type { Db } from '../db/schema';
import { invalidInput } from '../errors';
import { listLabelRows } from '../repositories/labels';
import { labelIdsOfTicket } from '../repositories/ticketLabels';
import type { UserContext } from './context';
import { labelsNamed } from './labelMaking';
import { eventEntry, type ActivityEntry } from './ticketWrites';

export interface LabelChange {
  labelIds: string[];
  entries: ActivityEntry[];
}

const sameSet = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length && left.every((id) => right.includes(id));

const together = (left: readonly string[], right: readonly string[]): string[] => [
  ...new Set([...left, ...right]),
];

// In the project's order, so the ticket keeps them that way whatever order they were sent in.
export async function chosenLabels(
  db: Db,
  projectId: string,
  wanted: readonly string[],
): Promise<LabelRow[]> {
  const labels = await listLabelRows(db, projectId);
  const known = new Set(labels.map((label) => label.id));
  if (!wanted.every((id) => known.has(id))) throw invalidInput('Choose labels of this project.');

  return labels.filter((label) => wanted.includes(label.id));
}

export interface LabelPick {
  projectId: string;
  actor: Actor;
  labelIds: readonly string[];
  newLabels?: readonly string[] | undefined;
}

// A new ticket's labels: those picked by id and those named, which are made first when the project
// has none of that name.
export async function newTicketLabels(
  db: Db,
  ctx: UserContext,
  pick: LabelPick,
): Promise<LabelChange> {
  const { projectId, actor } = pick;
  const named = await labelsNamed(db, ctx, { projectId, actor, names: pick.newLabels ?? [] });
  const labels = await chosenLabels(db, projectId, together(pick.labelIds, named.ids));
  if (labels.length > TICKET_LABELS_MAX) throw invalidInput(TOO_MANY_LABELS);

  return { labelIds: labels.map((label) => label.id), entries: named.entries };
}

export interface LabelEdit {
  ticket: { id: string; projectId: string };
  actor: Actor;
  labelIds?: readonly string[] | undefined;
  newLabels?: readonly string[] | undefined;
}

export async function labelChange(
  db: Db,
  ctx: UserContext,
  edit: LabelEdit,
): Promise<LabelChange | null> {
  const { ticket, actor, newLabels } = edit;
  if (edit.labelIds === undefined && newLabels === undefined) return null;

  const current = await labelIdsOfTicket(db, ticket.id);
  const named = await labelsNamed(db, ctx, {
    projectId: ticket.projectId,
    actor,
    names: newLabels ?? [],
  });
  const wanted = together(edit.labelIds ?? current, named.ids);
  const labels = await chosenLabels(db, ticket.projectId, wanted);
  const labelIds = labels.map((label) => label.id);
  if (sameSet(labelIds, current)) return null;
  if (labelIds.length > Math.max(TICKET_LABELS_MAX, current.length)) {
    throw invalidInput(TOO_MANY_LABELS);
  }

  const names = labels.map((label) => label.name).join(', ');
  const set = eventEntry(names ? `set labels to ${names}` : 'removed the labels');

  return { labelIds, entries: [...named.entries, set] };
}
