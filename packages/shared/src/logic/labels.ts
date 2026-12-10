import type { Label } from '../domain/label';
import { sortStatuses } from './statuses';

export const sortLabels = <T extends Pick<Label, 'position' | 'createdAt'>>(labels: readonly T[]) =>
  sortStatuses(labels);

// Labels saved before names were NFC-normalized may hold a decomposed letter.
const comparableName = (name: string): string => name.normalize('NFC').trim().toLowerCase();

export function findLabelByName<T extends Pick<Label, 'name'>>(
  labels: readonly T[],
  name: string,
): T | undefined {
  const wanted = comparableName(name);

  return labels.find((label) => comparableName(label.name) === wanted);
}

export function labelsOf<T extends Label>(labels: readonly T[], ids: readonly string[] = []): T[] {
  const wanted = new Set(ids);

  return sortLabels(labels.filter((label) => wanted.has(label.id)));
}

export const hasLabel = (ticket: { labelIds?: readonly string[] }, labelId: string): boolean =>
  ticket.labelIds?.includes(labelId) ?? false;

export const labelNames = (labels: readonly Pick<Label, 'name'>[]): string =>
  labels.map((label) => label.name).join(', ');
