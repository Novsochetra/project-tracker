import { sortLabels, type Label } from '@tracker/shared';

interface WithLabels {
  labels?: Label[];
}

export const withLabels = <T extends WithLabels>(
  data: T,
  update: (labels: Label[]) => Label[],
): T => ({ ...data, labels: update(data.labels ?? []) });

export function reorderLabelList(labels: readonly Label[], ids: readonly string[]): Label[] {
  const order = new Map(ids.map((id, index) => [id, index]));
  // A label missing from the order (made in another tab) may sit below zero, so it goes after.
  const lowest = Math.min(0, ...labels.map((label) => label.position));

  return sortLabels(
    labels.map((label) => ({
      ...label,
      position: order.get(label.id) ?? ids.length + label.position - lowest,
    })),
  );
}

export const upsertLabel = (labels: readonly Label[], label: Label): Label[] =>
  sortLabels([...labels.filter((item) => item.id !== label.id), label]);

export const removeLabel = (labels: readonly Label[], labelId: string): Label[] =>
  labels.filter((label) => label.id !== labelId);
