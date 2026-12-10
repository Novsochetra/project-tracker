import type { WorkflowAction, WorkflowProblem } from '@tracker/shared';
import { describe, expect, it } from 'vitest';
import {
  arrowTargets,
  chipText,
  concernsStep,
  draftChanged,
  draftOf,
  isDoneStep,
  moveLabel,
  movesFrom,
  routeTitle,
  saveInput,
  stepsInStatusOrder,
  suggestAction,
  targetName,
} from './draftModel';
import { savedWorkflow, STATUS, startDraft, stepIdOf, statuses } from './test/fixtures';

const stepOf = (statusId: string) => startDraft().steps.find((step) => step.statusId === statusId)!;

describe('draftOf and saveInput', () => {
  it('reads a saved workflow back in its saved order', () => {
    const saved = savedWorkflow();
    const shuffled = { ...saved, steps: [...saved.steps].reverse() };
    expect(draftOf(shuffled)).toEqual(startDraft());
  });

  it('sends whole pixels with the version it was opened at', () => {
    const draft = startDraft();
    draft.steps[0] = { ...draft.steps[0]!, x: 10.6, y: -3.2 };
    const input = saveInput(7, draft);
    expect(input.version).toBe(7);
    expect(input.steps[0]).toMatchObject({ x: 11, y: -3 });
    expect(input.arrows).toBe(draft.arrows);
  });

  it('tells a changed draft from the one it started as', () => {
    const draft = startDraft();
    expect(draftChanged(draft, startDraft())).toBe(false);
    expect(draftChanged(draft, { ...draft, arrows: [] })).toBe(true);
  });
});

describe('steps and moves', () => {
  it('lists steps by their status, then in draft order', () => {
    const draft = startDraft();
    const extra = { ...stepOf(STATUS.todo), id: 'todo-2', name: 'Triage' };
    const ordered = stepsInStatusOrder([...draft.steps.slice().reverse(), extra], statuses);
    expect(ordered.map((step) => step.name)).toEqual([
      'To do',
      'Triage',
      'In progress',
      'Need review',
      'Reviewed',
      'Done',
    ]);
  });

  it('knows a Done step', () => {
    expect(isDoneStep(stepOf(STATUS.done), statuses)).toBe(true);
    expect(isDoneStep(stepOf(STATUS.reviewed), statuses)).toBe(false);
  });

  it('names the moves out of a step', () => {
    const moves = movesFrom(startDraft(), stepIdOf(STATUS.review));
    expect(moves.map(({ arrow, target }) => moveLabel(arrow, target))).toEqual([
      'Submit → stays here',
      'Approve → Reviewed',
      'Request changes → To do',
    ]);
    const lost = { fromStepId: 'a', toStepId: 'gone', action: 'submit' as const };
    expect(moveLabel(lost, undefined)).toBe('Submit → Unnamed step');
  });

  it('offers every target, itself as staying, but not Done or the ones the action reaches', () => {
    const names = (action?: WorkflowAction) =>
      arrowTargets(startDraft(), statuses, stepIdOf(STATUS.review), action).map(
        (step) => step.name,
      );
    expect(names()).toEqual(['To do', 'In progress', 'Need review', 'Reviewed']);
    expect(names('request_changes')).toEqual(['In progress', 'Need review', 'Reviewed']);
    expect(names('submit')).toEqual(['To do', 'In progress', 'Reviewed']);
    const review = stepOf(STATUS.review);
    expect(targetName(review.id, review)).toBe('Stays here');
    expect(targetName(review.id, stepOf(STATUS.todo))).toBe('To do');
    expect(routeTitle(review, review)).toBe('Need review → stays here');
    expect(routeTitle(review, stepOf(STATUS.todo))).toBe('Need review → To do');
  });
});

describe('suggestAction', () => {
  it.each([
    [STATUS.todo, STATUS.progress, 'claim'],
    [STATUS.progress, STATUS.review, 'submit'],
    [STATUS.review, STATUS.reviewed, 'approve'],
    [STATUS.review, STATUS.progress, 'request_changes'],
    [STATUS.todo, STATUS.reviewed, 'claim'],
    [STATUS.reviewed, STATUS.progress, 'submit'],
    [STATUS.progress, STATUS.progress, 'claim'],
    [STATUS.review, STATUS.review, 'submit'],
  ])('from %s to %s offers %s', (from, to, action) => {
    expect(suggestAction(statuses, stepOf(from), stepOf(to))).toBe(action);
  });
});

describe('problems and chips', () => {
  it('pins a problem to its step or to the step its arrow leaves', () => {
    const draft = startDraft();
    const claim = draft.arrows.find((arrow) => arrow.action === 'claim')!;
    const onArrow: WorkflowProblem = { message: 'Pick an action.', arrowId: claim.id };
    expect(concernsStep(onArrow, draft, stepIdOf(STATUS.todo))).toBe(true);
    expect(concernsStep(onArrow, draft, stepIdOf(STATUS.progress))).toBe(false);
    expect(concernsStep({ message: 'Name it.', stepId: 'a' }, draft, 'a')).toBe(true);
    expect(concernsStep(null, draft, 'a')).toBe(false);
  });

  it('writes the chip with its condition when there is one', () => {
    expect(chipText({ action: 'submit', condition: '  ' })).toBe('Submit');
    expect(chipText({ action: 'approve', condition: ' tests pass ' })).toBe(
      'Approve · when tests pass',
    );
  });
});
