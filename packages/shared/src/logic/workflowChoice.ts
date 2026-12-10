import type { WorkflowAction, WorkflowArrow, WorkflowStep } from '../domain/workflow';
import { arrowsFrom, currentStep, findStepByName, type TicketAtStep } from './workflowGraph';
import { actionWord, movesSentence, type WorkflowGraph } from './workflowText';

export interface ArrowRequest {
  ticket: TicketAtStep & { key: string };
  graph: WorkflowGraph;
  action: WorkflowAction;
  // The name of the step to go to, needed only when several arrows of the action leave the step.
  to?: string;
}

export type ArrowChoice =
  | { ok: true; arrow: WorkflowArrow; from: WorkflowStep; to: WorkflowStep }
  | { ok: false; refusal: string };

const refused = (refusal: string): ArrowChoice => ({ ok: false, refusal });

// The arrow, or the clause after "MOB-1 is at Write tests" that says why there is none.
function pick(request: ArrowRequest, arrows: readonly WorkflowArrow[]): WorkflowArrow | string {
  const word = actionWord(request.action);
  const { graph, to } = request;
  if (to !== undefined && to.trim() !== '') {
    const target = findStepByName(graph.steps, to);
    const arrow = arrows.find((candidate) => candidate.toStepId === target?.id);

    return arrow ?? `, and no ${word} arrow leads from there to ${to.trim()}`;
  }

  if (arrows.length > 1) {
    return `, which ${arrows.length} ${word} arrows leave: name the step to go to with to`;
  }

  return arrows[0] ?? `, which no ${word} arrow leaves`;
}

// The arrow an agent's claim, submit or review takes, or a sentence saying why none and what the
// agent can do instead: "MOB-1 is at Write tests, which no approve arrow leaves. From there an
// agent can: submit → Need review (when the tests pass)."
export function chooseArrow(request: ArrowRequest): ArrowChoice {
  const { ticket, graph, action } = request;
  const from = currentStep(ticket, graph.steps);
  if (!from) {
    return refused(`${ticket.key} is at no step of the workflow, so no arrow leads on from it.`);
  }

  const choice = pick(request, arrowsFrom(graph.steps, graph.arrows, from.id, action));
  if (typeof choice === 'string') {
    return refused(`${ticket.key} is at ${from.name}${choice}. ${movesSentence(graph, from.id)}`);
  }

  // arrowsFrom keeps only arrows whose target is a step of the graph.
  const to = graph.steps.find((step) => step.id === choice.toStepId)!;

  return { ok: true, arrow: choice, from, to };
}
