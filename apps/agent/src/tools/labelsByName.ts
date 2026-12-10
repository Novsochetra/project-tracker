import { findLabelByName, sortLabels, type Label } from '@tracker/shared';
import { ToolError } from '../errors';

const MAKE_ONE =
  'Make it with create_label, or pass create_missing_labels: true ' +
  '(in the CLI: tracker label create, or --create-labels).';

function unknownLabel(known: readonly Label[], name: string): ToolError {
  const valid = known.map((candidate) => `"${candidate.name}"`).join(', ');
  const missing = `There is no label named "${name.trim()}".`;

  return new ToolError(
    valid
      ? `${missing} Valid labels: ${valid}. ${MAKE_ONE}`
      : `${missing} This project has no labels yet. ${MAKE_ONE}`,
  );
}

// A tracker from before labels sends none, which reads as a project without labels.
export function labelsByName(
  labels: readonly Label[] | undefined,
  names: readonly string[],
): Label[] {
  const known = sortLabels(labels ?? []);

  return names.map((name) => {
    const label = findLabelByName(known, name);
    if (label) return label;
    throw unknownLabel(known, name);
  });
}

export interface LabelChoice {
  labelIds: string[];
  // Names the project has no label for, which the tracker makes first.
  newLabels: string[];
}

export function chooseLabels(
  labels: readonly Label[] | undefined,
  names: readonly string[],
  createMissing: boolean,
): LabelChoice {
  const known = sortLabels(labels ?? []);
  const choice: LabelChoice = { labelIds: [], newLabels: [] };
  for (const name of names) {
    const label = findLabelByName(known, name);
    if (label) choice.labelIds.push(label.id);
    else if (createMissing) choice.newLabels.push(name.trim());
    else throw unknownLabel(known, name);
  }

  return choice;
}

// Sent only when there are some, so a tracker from before agents made labels reads the same body.
export const labelFields = ({ labelIds, newLabels }: LabelChoice) => ({
  labelIds,
  ...(newLabels.length > 0 ? { newLabels } : {}),
});
