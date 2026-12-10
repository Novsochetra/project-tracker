import { WORKFLOW_STEP_INSTRUCTIONS_MAX, type Workflow } from '@tracker/shared';
import { describe, expect, it } from 'vitest';
import { boundLines, STEP_TEXT_BUDGET_CHARS, ticketStepText } from '../../src/format/step';
import { formatTicket } from '../../src/format/ticket';
import { detail, ticket } from '../fixtures';
import { defaultGraph, testsFirstGraph } from '../workflowFixtures';

describe('ticketStepText', () => {
  it("prints the ticket's step and the moves from there with their tools", () => {
    expect(ticketStepText(ticket({ statusId: 's1' }), defaultGraph())).toEqual([
      '## Step: To do',
      'Moves from here:',
      '- claim_ticket → In progress',
      '- submit_for_review → Need review',
    ]);
    expect(ticketStepText(ticket({ statusId: 's3' }), defaultGraph())).toEqual([
      '## Step: Need review',
      'Moves from here:',
      '- submit_for_review → stays at Need review',
      '- review_ticket with verdict approved → Reviewed',
      '- review_ticket with verdict changes_requested → To do',
    ]);
  });

  it('prints the step instructions and names the step to go to when several moves of one kind leave', () => {
    const text = ticketStepText(
      ticket({ statusId: 's2', stepId: 'step-tests' }),
      testsFirstGraph(),
    );
    expect(text).toEqual([
      '## Step: Write tests',
      'Write the failing tests first, then make them pass.',
      'Moves from here:',
      '- submit_for_review with to: "Need review" → Need review (when the tests pass)',
      '- submit_for_review with to: "Design review" → Design review (when the screens changed)',
    ]);
  });

  it("reads a ticket without a step at its status's first step", () => {
    const [heading] = ticketStepText(ticket({ statusId: 's3', stepId: null }), testsFirstGraph());
    expect(heading).toBe('## Step: Need review');
  });

  it('says only a person moves a ticket on from a step no arrow leaves', () => {
    expect(ticketStepText(ticket({ statusId: 's5' }), defaultGraph())).toEqual([
      '## Step: Done',
      'No arrow leads on from here: only a person moves this ticket on.',
    ]);
  });

  it('prints nothing from a tracker older than workflows, or for a status without steps', () => {
    expect(ticketStepText(ticket(), null)).toEqual([]);
    expect(ticketStepText(ticket({ statusId: 'gone' }), defaultGraph())).toEqual([]);
  });

  it('keeps the whole instructions and leaves out moves past the budget, pointing to get_workflow', () => {
    const graph: Workflow = testsFirstGraph();
    const tests = graph.steps.find((step) => step.id === 'step-tests')!;
    tests.instructions = 'x'.repeat(WORKFLOW_STEP_INSTRUCTIONS_MAX);
    const condition = 'c'.repeat(200);
    graph.arrows = graph.steps.flatMap((target, index) =>
      ['submit', 'claim', 'approve', 'request_changes'].map((action, offset) => ({
        id: `a${index}-${action}`,
        projectId: 'p1',
        fromStepId: 'step-tests',
        toStepId: target.id,
        action: action as 'submit',
        condition,
        position: index * 4 + offset,
      })),
    );
    const text = ticketStepText(ticket({ statusId: 's2', stepId: 'step-tests' }), graph);
    expect(text.join('\n').length).toBeLessThanOrEqual(STEP_TEXT_BUDGET_CHARS);
    expect(text[1]).toBe(tests.instructions);
    expect(text.at(-1)).toMatch(/^- …and \d+ more moves: get_workflow lists every move\.$/);
  });
});

describe('boundLines', () => {
  it('keeps every line that fits, the last one without room for a note', () => {
    const lines = ['a'.repeat(10), 'b'.repeat(100)];
    expect(boundLines(lines, 111)).toEqual(lines);
  });

  it('notes how many lines it left out', () => {
    const lines = ['a'.repeat(50), 'b'.repeat(50), 'c'.repeat(50), 'd'.repeat(50)];
    expect(boundLines(lines, 200)).toEqual([
      lines[0],
      lines[1],
      '- …and 2 more moves: get_workflow lists every move.',
    ]);
  });
});

describe('formatTicket with a Step block', () => {
  it("puts it after the project's and labels' instructions, before the description", () => {
    const ticketDetail = detail({
      project: { ...detail().project, instructions: 'Use British spelling.' },
    });
    const text = formatTicket(ticketDetail, undefined, ['## Step: To do', 'Moves from here:']);
    expect(text).toContain(
      '## Project instructions\nUse British spelling.\n\n## Step: To do\nMoves from here:\n\n## Description',
    );
  });
});
