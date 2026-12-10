import { WORKFLOW_STEP_SPACING, type WorkflowDraft } from '@tracker/shared';
import { describe, expect, it } from 'vitest';
import { draftReducer, removedBy, type DraftAction } from './draftReducer';
import { STATUS, startDraft, stepIdOf, statuses } from './test/fixtures';

const run = (draft: WorkflowDraft, ...actions: DraftAction[]): WorkflowDraft =>
  actions.reduce(draftReducer, draft);

const progress = statuses.find((status) => status.id === STATUS.progress)!;
const todoStep = stepIdOf(STATUS.todo);
const progressStep = stepIdOf(STATUS.progress);
const reviewStep = stepIdOf(STATUS.review);

describe('draftReducer', () => {
  it('adds a step after the last one, named after its status and kept unique', () => {
    const draft = run(startDraft(), { type: 'addStep', id: 'new-1', status: progress });
    const last = startDraft().steps.at(-1)!;
    expect(draft.steps.at(-1)).toEqual({
      id: 'new-1',
      statusId: STATUS.progress,
      name: 'In progress 2',
      instructions: '',
      x: last.x + WORKFLOW_STEP_SPACING,
      y: last.y,
    });
  });

  it('places the first step of an empty workflow at the origin', () => {
    const draft = run({ steps: [], arrows: [] }, { type: 'addStep', id: 'a', status: progress });
    expect(draft.steps[0]).toMatchObject({ name: 'In progress', x: 0, y: 0 });
  });

  it('moves, renames, re-statuses and instructs a step, leaving the others alone', () => {
    const before = startDraft();
    const draft = run(
      before,
      { type: 'moveStep', id: progressStep, x: 40, y: 200 },
      { type: 'editStep', id: progressStep, edit: { name: 'Write tests' } },
      { type: 'editStep', id: progressStep, edit: { statusId: STATUS.review } },
      { type: 'editStep', id: progressStep, edit: { instructions: 'Red first.' } },
    );
    expect(draft.steps[1]).toEqual({
      id: progressStep,
      statusId: STATUS.review,
      name: 'Write tests',
      instructions: 'Red first.',
      x: 40,
      y: 200,
    });
    expect(draft.steps[0]).toBe(before.steps[0]);
  });

  it('deletes a step with every arrow into or out of it, and Undo puts all back in place', () => {
    const before = startDraft();
    const removed = removedBy(before, { stepId: progressStep });
    const deleted = run(before, { type: 'deleteStep', id: progressStep });
    expect(deleted.steps.map((step) => step.id)).not.toContain(progressStep);
    expect(
      deleted.arrows.some(
        (arrow) => arrow.fromStepId === progressStep || arrow.toStepId === progressStep,
      ),
    ).toBe(false);
    expect(removed.arrows).toHaveLength(2);

    expect(run(deleted, { type: 'restore', removed })).toEqual(before);
  });

  it('adds an arrow, and drawing the same one again only takes its new condition', () => {
    const arrow = {
      id: 'a1',
      fromStepId: reviewStep,
      toStepId: progressStep,
      action: 'request_changes' as const,
      condition: '',
    };
    const once = run(startDraft(), { type: 'addArrow', arrow });
    expect(once.arrows.at(-1)).toEqual(arrow);

    const twice = run(once, {
      type: 'addArrow',
      arrow: { ...arrow, id: 'a2', condition: 'a small fix' },
    });
    expect(twice.arrows).toHaveLength(once.arrows.length);
    expect(twice.arrows.at(-1)).toEqual({ ...arrow, condition: 'a small fix' });
  });

  it('draws an arrow back to its own step, as staying put', () => {
    const arrow = {
      id: 'stay',
      fromStepId: progressStep,
      toStepId: progressStep,
      action: 'claim' as const,
      condition: '',
    };
    expect(run(startDraft(), { type: 'addArrow', arrow }).arrows.at(-1)).toEqual(arrow);
  });

  it("edits an arrow's action and condition, and deletes it with Undo", () => {
    const before = startDraft();
    const id = before.arrows[0]!.id;
    const edited = run(before, {
      type: 'editArrow',
      id,
      edit: { action: 'submit', condition: 'tests pass' },
    });
    expect(edited.arrows[0]).toMatchObject({ action: 'submit', condition: 'tests pass' });

    const removed = removedBy(edited, { arrowId: id });
    const deleted = run(edited, { type: 'deleteArrow', id });
    expect(deleted.arrows.map((arrow) => arrow.id)).not.toContain(id);
    expect(deleted.steps).toEqual(edited.steps);
    expect(run(deleted, { type: 'restore', removed })).toEqual(edited);
  });

  it('brings an arrow back only while both its steps are there', () => {
    const before = startDraft();
    const id = before.arrows[0]!.id;
    const removed = removedBy(before, { arrowId: id });
    const draft = run(
      before,
      { type: 'deleteArrow', id },
      { type: 'deleteStep', id: todoStep },
      { type: 'restore', removed },
    );
    expect(draft.arrows.map((arrow) => arrow.id)).not.toContain(id);
  });

  it('starts over from a draft it is given', () => {
    const fresh = { steps: [], arrows: [] };
    expect(run(startDraft(), { type: 'reset', draft: fresh })).toBe(fresh);
  });
});
