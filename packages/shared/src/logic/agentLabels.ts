import { AGENT_LABELS_MAX, type Label } from '../domain/label';

export const AGENT_LABEL_FIELDS_REFUSED =
  "An agent sets only a label's name; a person sets its color, template and instructions.";

export const AGENT_LABELS_FULL =
  `Agents have made ${AGENT_LABELS_MAX} labels in this project, the most they may. Ask the ` +
  'person to make this label, or to delete labels agents made that are no longer used.';

const PERSON_ONLY_FIELDS = ['color', 'template', 'instructions'] as const;

// A label's instructions go into every ticket an agent reads with it, so an agent names a label
// and nothing more. Any value counts, an empty one too: the body names a field it may not set.
export function personOnlyLabelFields(body: unknown): string[] {
  if (typeof body !== 'object' || body === null) return [];

  return PERSON_ONLY_FIELDS.filter((field) => field in body);
}

export const labelsMadeByAgents = (labels: readonly Pick<Label, 'createdByAgent'>[]): number =>
  labels.filter((label) => label.createdByAgent !== '').length;

export const agentsMayMakeLabel = (labels: readonly Pick<Label, 'createdByAgent'>[]): boolean =>
  labelsMadeByAgents(labels) < AGENT_LABELS_MAX;
