import { randomUUID } from 'node:crypto';
import {
  AGENT_LABELS_FULL,
  agentsMayMakeLabel,
  findLabelByName,
  newLabelColor,
  type Actor,
} from '@tracker/shared';
import type { LabelRow } from '../db/labelTables';
import type { Db } from '../db/schema';
import { conflict } from '../errors';
import { insertLabel, listLabelRows } from '../repositories/labels';
import { lockProjectRow, updateProjectRow } from '../repositories/projects';
import type { UserContext } from './context';
import { eventEntry, type ActivityEntry } from './ticketWrites';

export interface NewLabelValues {
  name: string;
  color?: string | undefined;
  template?: string | undefined;
  instructions?: string | undefined;
}

export interface LabelMaking {
  projectId: string;
  actor: Actor;
  values: NewLabelValues;
}

export interface MadeLabel {
  label: LabelRow;
  made: boolean;
}

// A new label goes above the others, so the newest release label leads every list.
const topPosition = (labels: readonly LabelRow[]): number =>
  labels.reduce((min, label) => Math.min(min, label.position - 1), 0);

function newLabelRow(labels: readonly LabelRow[], making: LabelMaking, at: number): LabelRow {
  const { projectId, actor, values } = making;

  return {
    id: randomUUID(),
    projectId,
    name: values.name,
    color: values.color ?? newLabelColor(labels),
    template: values.template ?? '',
    instructions: values.instructions ?? '',
    position: topPosition(labels),
    createdAt: at,
    createdByAgent: actor.kind === 'agent' ? actor.name : '',
  };
}

// The project's row is locked before its labels are read: on Postgres two makers at once would
// otherwise each miss the other's label and both pass the agents' cap or both make the name.
export async function findOrMakeLabel(
  trx: Db,
  ctx: UserContext,
  making: LabelMaking,
): Promise<MadeLabel> {
  await lockProjectRow(trx, making.projectId);
  const labels = await listLabelRows(trx, making.projectId);
  const existing = findLabelByName(labels, making.values.name);
  if (existing) return { label: existing, made: false };

  if (making.actor.kind === 'agent' && !agentsMayMakeLabel(labels)) {
    throw conflict(AGENT_LABELS_FULL);
  }

  const label = newLabelRow(labels, making, ctx.now());
  await insertLabel(trx, label);
  await updateProjectRow(trx, making.projectId, { updatedAt: label.createdAt });

  return { label, made: true };
}

export interface NamedLabels {
  ids: string[];
  entries: ActivityEntry[];
}

export interface LabelNaming {
  projectId: string;
  actor: Actor;
  names: readonly string[];
}

// Labels named for a ticket: the ones the project lacks are made with their name only, and the
// ticket's activity says which.
export async function labelsNamed(
  trx: Db,
  ctx: UserContext,
  naming: LabelNaming,
): Promise<NamedLabels> {
  const { projectId, actor } = naming;
  const named: NamedLabels = { ids: [], entries: [] };
  for (const name of naming.names) {
    const { label, made } = await findOrMakeLabel(trx, ctx, { projectId, actor, values: { name } });
    if (!named.ids.includes(label.id)) named.ids.push(label.id);
    if (made) named.entries.push(eventEntry(`made the label “${label.name}”`));
  }

  return named;
}
