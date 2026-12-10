import {
  currentStep,
  WORKFLOW_STEP_INSTRUCTIONS_MAX,
  workflowStepText,
  type TicketAtStep,
  type WorkflowGraph,
  type WorkflowStep,
} from '@tracker/shared';
import { cutText, formatCount } from './text';

// The step's name and instructions (up to 5,000 characters) always fit; only a step that very many
// arrows leave, with long conditions, has moves left out, which get_workflow lists in full. It keeps
// a ticket's text under TICKET_TEXT_BOUND_CHARS.
export const STEP_TEXT_BUDGET_CHARS = 6_000;

const leftOutNote = (count: number): string =>
  `- …and ${formatCount(count)} more ${count === 1 ? 'move' : 'moves'}: get_workflow lists every move.`;

// Room for the note, so the lines with it stay within their budget; the last line needs none.
const NOTE_ROOM = 80;

export function boundLines(lines: readonly string[], budget: number): string[] {
  const kept: string[] = [];
  let used = 0;
  for (const [index, line] of lines.entries()) {
    used += line.length + 1;
    const room = index === lines.length - 1 ? budget + 1 : budget - NOTE_ROOM;
    if (used > room) return [...kept, leftOutNote(lines.length - index)];

    kept.push(line);
  }

  return kept;
}

// Saved steps keep to the limit; cutting here keeps the budget's sum true whatever a tracker sends.
const withinLimit = (step: WorkflowStep): WorkflowStep => ({
  ...step,
  instructions: cutText(step.instructions.trim(), WORKFLOW_STEP_INSTRUCTIONS_MAX),
});

// The Step block of a ticket: where it is in the workflow, what to do there and the moves from there.
export function ticketStepText(ticket: TicketAtStep, graph: WorkflowGraph | null): string[] {
  const step = graph && currentStep(ticket, graph.steps);
  if (!graph || !step) return [];

  return boundLines(workflowStepText(withinLimit(step), graph, '##'), STEP_TEXT_BUDGET_CHARS);
}
