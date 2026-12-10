import { describe, expect, it } from 'vitest';
import {
  WORKFLOW_STEP_SPACING,
  arrowsFrom,
  currentStep,
  defaultWorkflow,
  findStepByName,
  nextStepPlace,
  uniqueStepName,
} from '../src/logic/workflowGraph';
import { validateWorkflow } from '../src/logic/workflowValidation';
import { ARROWS, STATUSES, STEPS, arrow, status, step } from './workflowFixtures';

const moves = (statuses = STATUSES) =>
  defaultWorkflow(statuses).arrows.map((one) => [one.fromStepId, one.action, one.toStepId]);

describe('defaultWorkflow', () => {
  it('gives one step per status, in status order, laid left to right', () => {
    const shuffled = [STATUSES[3]!, STATUSES[0]!, STATUSES[4]!, STATUSES[1]!, STATUSES[2]!];
    const { steps } = defaultWorkflow(shuffled);

    expect(steps.map((one) => [one.statusId, one.name, one.x, one.y])).toEqual([
      ['todo', 'To do', 0, 0],
      ['in_progress', 'In progress', WORKFLOW_STEP_SPACING, 0],
      ['in_review', 'Need review', 2 * WORKFLOW_STEP_SPACING, 0],
      ['reviewed', 'Reviewed', 3 * WORKFLOW_STEP_SPACING, 0],
      ['done', 'Done', 4 * WORKFLOW_STEP_SPACING, 0],
    ]);
    expect(steps.every((one) => one.instructions === '')).toBe(true);
  });

  it("draws today's flow: claim, submit, approve and request changes", () => {
    expect(moves()).toEqual([
      ['step-todo', 'claim', 'step-in_progress'],
      ['step-in_progress', 'submit', 'step-in_review'],
      ['step-in_review', 'approve', 'step-reviewed'],
      ['step-in_review', 'request_changes', 'step-todo'],
    ]);
  });

  it('goes to the first status of a category, as resolveStatus does', () => {
    const statuses = [...STATUSES, status('backlog', 'todo', -1)];

    expect(moves(statuses)).toContainEqual(['step-in_review', 'request_changes', 'step-backlog']);
    expect(moves(statuses)).toContainEqual(['step-backlog', 'claim', 'step-in_progress']);
  });

  it("uses resolveStatus's fallbacks when a category is missing", () => {
    const statuses = [
      status('todo', 'todo', 0),
      status('doing', 'in_progress', 1),
      status('checked', 'reviewed', 2),
      status('done', 'done', 3),
    ];

    expect(moves(statuses)).toEqual([
      ['step-todo', 'claim', 'step-doing'],
      ['step-doing', 'submit', 'step-checked'],
    ]);
  });

  it('leaves out an arrow whose source is missing, that leads to itself or into Done', () => {
    const noReviewed = [
      status('todo', 'todo', 0),
      status('doing', 'in_progress', 1),
      status('check', 'in_review', 2),
      status('done', 'done', 3),
    ];

    expect(moves(noReviewed)).toEqual([
      ['step-todo', 'claim', 'step-doing'],
      ['step-doing', 'submit', 'step-check'],
      ['step-check', 'request_changes', 'step-todo'],
    ]);
    expect(moves([status('todo', 'todo', 0), status('done', 'done', 1)])).toEqual([]);
    expect(moves([status('doing', 'in_progress', 0), status('done', 'done', 1)])).toEqual([]);
    expect(defaultWorkflow([])).toEqual({ steps: [], arrows: [] });
  });

  it('gives a graph validateWorkflow accepts, with ids that fit the API', () => {
    const statuses = STATUSES.map((one) => ({ ...one, id: crypto.randomUUID() }));
    const draft = defaultWorkflow(statuses);

    expect(validateWorkflow(draft, statuses)).toBeNull();
    expect([...draft.steps, ...draft.arrows].every((one) => one.id.length <= 64)).toBe(true);
  });
});

describe('nextStepPlace', () => {
  it('puts a new step after the last one, on its row', () => {
    const steps = [
      { ...step('a', 'todo', 0), x: 500, y: 40 },
      { ...step('b', 'todo', 1), x: 100, y: 200 },
    ];

    expect(nextStepPlace(steps)).toEqual({ x: 100 + WORKFLOW_STEP_SPACING, y: 200, position: 2 });
    expect(nextStepPlace([])).toEqual({ x: 0, y: 0, position: 0 });
  });
});

describe('currentStep', () => {
  it("is the ticket's step while it belongs to the ticket's status", () => {
    expect(currentStep({ statusId: 'in_progress', stepId: 'build' }, STEPS)?.id).toBe('build');
  });

  it("is the status's first step when the ticket has none, or one of another status", () => {
    expect(currentStep({ statusId: 'in_progress', stepId: null }, STEPS)?.id).toBe('tests');
    expect(currentStep({ statusId: 'in_progress' }, STEPS)?.id).toBe('tests');
    expect(currentStep({ statusId: 'in_progress', stepId: 'todo' }, STEPS)?.id).toBe('tests');
    expect(currentStep({ statusId: 'in_progress', stepId: 'gone' }, STEPS)?.id).toBe('tests');
  });

  it('goes by position, not by the order steps are listed in', () => {
    expect(currentStep({ statusId: 'in_progress' }, [...STEPS].reverse())?.id).toBe('tests');
  });

  it('is undefined for a status with no step', () => {
    expect(currentStep({ statusId: 'blocked' }, STEPS)).toBeUndefined();
  });
});

describe('arrowsFrom', () => {
  it('lists the arrows of an action leaving a step, in position order', () => {
    const reordered = [...ARROWS].reverse();

    expect(
      arrowsFrom(STEPS, reordered, 'review', 'request_changes').map((one) => one.toStepId),
    ).toEqual(['tests', 'build']);
    expect(arrowsFrom(STEPS, ARROWS, 'review', 'submit')).toEqual([]);
  });

  it('lists every arrow leaving a step without an action', () => {
    expect(arrowsFrom(STEPS, ARROWS, 'review').map((one) => one.action)).toEqual([
      'approve',
      'request_changes',
      'request_changes',
    ]);
  });

  it('leaves out an arrow whose target is not a step', () => {
    expect(arrowsFrom(STEPS, [arrow('todo', 'claim', 'gone')], 'todo', 'claim')).toEqual([]);
  });
});

describe('findStepByName', () => {
  it('matches trimmed and in any case', () => {
    expect(findStepByName(STEPS, '  write TESTS ')?.id).toBe('tests');
    expect(findStepByName(STEPS, 'Ship')).toBeUndefined();
  });
});

describe('uniqueStepName', () => {
  it('keeps a free name and numbers a taken one', () => {
    expect(uniqueStepName(STEPS, ' Blocked ')).toBe('Blocked');
    expect(uniqueStepName(STEPS, 'implement')).toBe('implement 2');
    expect(uniqueStepName([...STEPS, step('x', 'todo', 9, 'Implement 2')], 'Implement')).toBe(
      'Implement 3',
    );
  });
});
