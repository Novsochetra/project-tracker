import {
  sortStatuses,
  workflowStepText,
  type Project,
  type Status,
  type Workflow,
  type WorkflowStep,
} from '@tracker/shared';
import { cutText, formatCount } from './text';

// The steps' instructions share this, so 40 steps of 5,000 characters stay readable in one answer.
// With the names, statuses and 120 arrows of the longest conditions the text stays under
// WORKFLOW_TEXT_BOUND_CHARS.
export const WORKFLOW_INSTRUCTIONS_BUDGET_CHARS = 20_000;
export const WORKFLOW_TEXT_BOUND_CHARS = 90_000;

// Each part gets what it needs up to an even share of what is left, the shortest first, so short
// instructions leave their room to long ones.
export function fairShares(lengths: readonly number[], budget: number): number[] {
  const shares = lengths.map(() => 0);
  const shortestFirst = lengths
    .map((length, index) => ({ length, index }))
    .sort((left, right) => left.length - right.length);
  let left = budget;
  for (const [rank, { length, index }] of shortestFirst.entries()) {
    const share = Math.min(length, Math.floor(left / (shortestFirst.length - rank)));
    shares[index] = share;
    left -= share;
  }

  return shares;
}

function cutInstructions(text: string, share: number): string {
  if (text.length <= share) return text;

  const part = cutText(text, share);
  const note = `(Cut after ${formatCount(part.length)} of ${formatCount(text.length)} characters. get_ticket on a ticket at this step shows them whole.)`;

  return `${part.trimEnd()}\n${note}`;
}

export function stepsInStatusOrder(
  steps: readonly WorkflowStep[],
  statuses: readonly Status[],
): WorkflowStep[] {
  const order = new Map(sortStatuses(statuses).map((status, index) => [status.id, index]));
  const rank = (step: WorkflowStep) => order.get(step.statusId) ?? order.size;

  return [...steps].sort(
    (left, right) => rank(left) - rank(right) || left.position - right.position,
  );
}

const statusLine = (step: WorkflowStep, statuses: readonly Status[]): string => {
  const status = statuses.find((candidate) => candidate.id === step.statusId);

  return status ? `Status: ${status.name} (${status.category})` : 'Status: Unknown status';
};

function stepBlock(step: WorkflowStep, workflow: Workflow, statuses: readonly Status[]): string {
  const [heading = '', ...rest] = workflowStepText(step, workflow, '##');

  return [heading, statusLine(step, statuses), ...rest].join('\n');
}

const INTRO =
  'Steps in board order, each with its status, instructions and the moves an agent makes from it. ' +
  'Agents take a move with the tool it names; move_ticket moves a ticket to any step but a Done one, ' +
  "only when the person asks or a step's instructions say so. Only a person edits the workflow.";

export function formatWorkflow(
  workflow: Workflow,
  project: Pick<Project, 'name' | 'key'>,
  statuses: readonly Status[],
): string {
  const header = `# Workflow of ${project.name} (${project.key})\n${INTRO}`;
  if (workflow.steps.length === 0) return `${header}\n\nThe workflow has no steps.`;

  const steps = stepsInStatusOrder(workflow.steps, statuses);
  const shares = fairShares(
    steps.map((step) => step.instructions.trim().length),
    WORKFLOW_INSTRUCTIONS_BUDGET_CHARS,
  );
  const blocks = steps.map((step, index) => {
    const instructions = cutInstructions(step.instructions.trim(), shares[index] ?? 0);

    return stepBlock({ ...step, instructions }, workflow, statuses);
  });

  return [header, ...blocks].join('\n\n');
}
