import type { WorkflowDraft } from '@tracker/shared';
import { describe, expect, it } from 'vitest';
import type { WorkflowArrowRow, WorkflowStepRow } from '../../src/db/workflowTables';
import { planWorkflowSave } from '../../src/services/workflowSave';

const savedStep = (id: string, position: number): WorkflowStepRow => ({
  id,
  projectId: 'p1',
  statusId: 'todo',
  name: id,
  instructions: '',
  x: 0,
  y: 0,
  position,
  createdAt: 100 + position,
});

const SAVED = {
  steps: [savedStep('a', 0), savedStep('b', 1)],
  arrows: [
    {
      id: 'ab',
      projectId: 'p1',
      fromStepId: 'a',
      toStepId: 'b',
      action: 'claim',
      condition: '',
      position: 0,
    } satisfies WorkflowArrowRow,
  ],
};

const DRAFT: WorkflowDraft = {
  steps: [
    { id: 'new', statusId: 'doing', name: ' New ', instructions: ' Plan. ', x: 5, y: 6 },
    { id: 'b', statusId: 'todo', name: 'B', instructions: '', x: 1, y: 2 },
  ],
  arrows: [
    { id: 'ab', fromStepId: 'b', toStepId: 'new', action: 'submit', condition: ' tests pass ' },
    { id: 'other-project', fromStepId: 'new', toStepId: 'b', action: 'claim', condition: '' },
  ],
};

function plan(draft = DRAFT) {
  let next = 0;
  const newId = () => {
    next += 1;

    return `fresh-${next}`;
  };

  return planWorkflowSave(draft, SAVED, { projectId: 'p1', now: 999, newId });
}

describe('planWorkflowSave', () => {
  it("keeps this project's ids and gives every other id a fresh one", () => {
    const { kept, added, removedIds, arrows } = plan();

    expect(kept.map((step) => step.id)).toEqual(['b']);
    expect(added.map((step) => step.id)).toEqual(['fresh-1']);
    expect(removedIds).toEqual(['a']);
    expect(arrows.map((arrow) => [arrow.id, arrow.fromStepId, arrow.toStepId])).toEqual([
      ['ab', 'b', 'fresh-1'],
      ['fresh-2', 'fresh-1', 'b'],
    ]);
  });

  it('places steps and arrows in the order sent, trims their text and keeps when a step was made', () => {
    const { kept, added, arrows } = plan();

    expect(added[0]).toEqual({
      id: 'fresh-1',
      projectId: 'p1',
      statusId: 'doing',
      name: 'New',
      instructions: 'Plan.',
      x: 5,
      y: 6,
      position: 0,
      createdAt: 999,
    });
    expect(kept[0]).toMatchObject({ position: 1, createdAt: 101, x: 1, y: 2 });
    expect(arrows.map((arrow) => [arrow.position, arrow.action, arrow.condition])).toEqual([
      [0, 'submit', 'tests pass'],
      [1, 'claim', ''],
    ]);
  });

  it('removes every step when none is sent', () => {
    expect(plan({ steps: [], arrows: [] })).toEqual({
      kept: [],
      added: [],
      removedIds: ['a', 'b'],
      arrows: [],
    });
  });
});
