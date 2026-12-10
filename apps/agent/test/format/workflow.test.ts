import {
  WORKFLOW_ARROWS_MAX,
  WORKFLOW_CONDITION_MAX,
  WORKFLOW_STEP_INSTRUCTIONS_MAX,
  WORKFLOW_STEP_NAME_MAX,
  WORKFLOW_STEPS_MAX,
  type Workflow,
} from '@tracker/shared';
import { describe, expect, it } from 'vitest';
import {
  fairShares,
  formatWorkflow,
  WORKFLOW_INSTRUCTIONS_BUDGET_CHARS,
  WORKFLOW_TEXT_BOUND_CHARS,
} from '../../src/format/workflow';
import { detail, statuses } from '../fixtures';
import { testsFirstGraph } from '../workflowFixtures';

const project = detail().project;

describe('fairShares', () => {
  it('gives short parts what they need and splits the rest evenly', () => {
    expect(fairShares([10, 500, 500], 610)).toEqual([10, 300, 300]);
    expect(fairShares([100, 200], 1_000)).toEqual([100, 200]);
    expect(fairShares([], 100)).toEqual([]);
  });

  it('never gives more than the budget', () => {
    const shares = fairShares([7, 9_000, 3, 4_000, 4_000], 5_000);
    expect(shares.reduce((sum, share) => sum + share, 0)).toBeLessThanOrEqual(5_000);
    expect(shares).toEqual([7, 1_664, 3, 1_663, 1_663]);
  });
});

describe('formatWorkflow', () => {
  it('lists the steps in board order with their status, instructions and moves', () => {
    const graph = testsFirstGraph();
    graph.steps.reverse();
    const text = formatWorkflow(graph, project, statuses());
    const blocks = text.split('\n\n');
    expect(blocks[0]).toMatch(/^# Workflow of Mobile app \(MOB\)\nSteps in board order/);
    expect(blocks.slice(1).map((block) => block.split('\n')[0])).toEqual([
      '## Step: To do',
      '## Step: Write tests',
      '## Step: Need review',
      '## Step: Design review',
      '## Step: Reviewed',
      '## Step: Done',
    ]);
    expect(blocks[2]).toBe(
      [
        '## Step: Write tests',
        'Status: In progress (in_progress)',
        'Write the failing tests first, then make them pass.',
        'Moves from here:',
        '- submit_for_review with to: "Need review" → Need review (when the tests pass)',
        '- submit_for_review with to: "Design review" → Design review (when the screens changed)',
      ].join('\n'),
    );
  });

  it('says when the workflow has no steps', () => {
    const empty: Workflow = { version: 0, steps: [], arrows: [] };
    expect(formatWorkflow(empty, project, statuses())).toMatch(/\n\nThe workflow has no steps\.$/);
  });

  it('cuts long instructions to their share and stays under its bound at every limit', () => {
    const graph = testsFirstGraph();
    const name = (index: number) => `${index}`.padEnd(WORKFLOW_STEP_NAME_MAX, 'n');
    graph.steps = Array.from({ length: WORKFLOW_STEPS_MAX }, (_, index) => ({
      ...graph.steps[0]!,
      id: `step${index}`,
      name: name(index),
      statusId: `s${(index % 4) + 1}`,
      instructions: 'i'.repeat(WORKFLOW_STEP_INSTRUCTIONS_MAX),
      position: index,
    }));
    graph.arrows = Array.from({ length: WORKFLOW_ARROWS_MAX }, (_, index) => ({
      id: `arrow${index}`,
      projectId: 'p1',
      fromStepId: `step${index % WORKFLOW_STEPS_MAX}`,
      toStepId: `step${(index + 1) % WORKFLOW_STEPS_MAX}`,
      action: 'request_changes',
      condition: 'c'.repeat(WORKFLOW_CONDITION_MAX),
      position: index,
    }));
    const text = formatWorkflow(graph, project, statuses());
    expect(text.length).toBeLessThan(WORKFLOW_TEXT_BOUND_CHARS);
    expect(text.match(/i{100,}/g)?.join('').length).toBeLessThanOrEqual(
      WORKFLOW_INSTRUCTIONS_BUDGET_CHARS,
    );
    expect(text).toContain(
      '(Cut after 500 of 5,000 characters. get_ticket on a ticket at this step shows them whole.)',
    );
    expect(text.match(/- review_ticket with verdict changes_requested/g)).toHaveLength(
      WORKFLOW_ARROWS_MAX,
    );
  });
});
