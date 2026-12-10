import {
  WORKFLOW_ACTION_LABELS,
  type Workflow,
  type WorkflowAction,
  type WorkflowArrow,
  type WorkflowStep,
} from '../domain/workflow';
import { arrowsFrom } from './workflowGraph';

export type WorkflowGraph = Pick<Workflow, 'steps' | 'arrows'>;

// What an agent calls to take an arrow of each action.
export const WORKFLOW_ACTION_TOOLS: Record<WorkflowAction, string> = {
  claim: 'claim_ticket',
  submit: 'submit_for_review',
  approve: 'review_ticket with verdict approved',
  request_changes: 'review_ticket with verdict changes_requested',
};

export const actionWord = (action: WorkflowAction): string =>
  WORKFLOW_ACTION_LABELS[action].toLowerCase();

// People often start a condition with "when" themselves; the sentence already says it.
const whenText = (condition: string): string => {
  const text = condition.trim().replace(/^when\s+/i, '');

  return text ? ` (when ${text})` : '';
};

const stepName = (graph: WorkflowGraph, stepId: string): string =>
  graph.steps.find((step) => step.id === stepId)?.name ?? stepId;

// An arrow back to its own step does the action's write and leaves the ticket where it is.
const landing = (graph: WorkflowGraph, arrow: WorkflowArrow): string => {
  const name = stepName(graph, arrow.toStepId);

  return arrow.toStepId === arrow.fromStepId ? `stays at ${name}` : name;
};

export const describeMove = (graph: WorkflowGraph, arrow: WorkflowArrow): string =>
  `${actionWord(arrow.action)} → ${landing(graph, arrow)}${whenText(arrow.condition)}`;

// "From there an agent can: submit → Need review (when the tests pass)."
export function movesSentence(graph: WorkflowGraph, stepId: string): string {
  const moves = arrowsFrom(graph.steps, graph.arrows, stepId);
  if (moves.length === 0) return 'No arrow leads on from there, so only a person moves it on.';

  return `From there an agent can: ${moves.map((arrow) => describeMove(graph, arrow)).join('; ')}.`;
}

function moveLine(graph: WorkflowGraph, arrow: WorkflowArrow, moves: readonly WorkflowArrow[]) {
  const target = stepName(graph, arrow.toStepId);
  const sameAction = moves.filter((move) => move.action === arrow.action).length;
  const to = sameAction > 1 ? ` with to: "${target}"` : '';

  return `- ${WORKFLOW_ACTION_TOOLS[arrow.action]}${to} → ${landing(graph, arrow)}${whenText(arrow.condition)}`;
}

// The Step block of what an agent reads of a ticket: where it is, what to do there and the moves
// it can make from there.
export function workflowStepText(
  step: Pick<WorkflowStep, 'id' | 'name' | 'instructions'>,
  graph: WorkflowGraph,
  heading = '##',
): string[] {
  const instructions = step.instructions.trim();
  const moves = arrowsFrom(graph.steps, graph.arrows, step.id);
  const moveLines =
    moves.length === 0
      ? ['No arrow leads on from here: only a person moves this ticket on.']
      : ['Moves from here:', ...moves.map((arrow) => moveLine(graph, arrow, moves))];

  return [`${heading} Step: ${step.name}`, ...(instructions ? [instructions] : []), ...moveLines];
}
