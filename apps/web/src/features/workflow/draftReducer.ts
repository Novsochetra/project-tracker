import {
  nextStepPlace,
  uniqueStepName,
  type Status,
  type WorkflowDraft,
  type WorkflowDraftArrow,
  type WorkflowDraftStep,
} from '@tracker/shared';

// What a delete took out and where it stood, so Undo puts it back in place.
export interface Removed {
  steps: Array<{ step: WorkflowDraftStep; index: number }>;
  arrows: Array<{ arrow: WorkflowDraftArrow; index: number }>;
}

export type StepEdit = Partial<Pick<WorkflowDraftStep, 'name' | 'statusId' | 'instructions'>>;

export type ArrowEdit = Partial<Pick<WorkflowDraftArrow, 'action' | 'condition'>>;

export type DraftAction =
  | { type: 'addStep'; id: string; status: Pick<Status, 'id' | 'name'> }
  | { type: 'moveStep'; id: string; x: number; y: number }
  | { type: 'editStep'; id: string; edit: StepEdit }
  | { type: 'deleteStep'; id: string }
  | { type: 'addArrow'; arrow: WorkflowDraftArrow }
  | { type: 'editArrow'; id: string; edit: ArrowEdit }
  | { type: 'deleteArrow'; id: string }
  | { type: 'restore'; removed: Removed }
  | { type: 'reset'; draft: WorkflowDraft };

function addStep(draft: WorkflowDraft, id: string, status: Pick<Status, 'id' | 'name'>) {
  const placed = draft.steps.map((step, position) => ({ x: step.x, y: step.y, position }));
  const { x, y } = nextStepPlace(placed);
  const name = uniqueStepName(draft.steps, status.name);
  const step = { id, statusId: status.id, name, instructions: '', x, y };

  return { ...draft, steps: [...draft.steps, step] };
}

const editStep = (draft: WorkflowDraft, id: string, edit: Partial<WorkflowDraftStep>) => ({
  ...draft,
  steps: draft.steps.map((step) => (step.id === id ? { ...step, ...edit } : step)),
});

const sameRoute = (arrow: WorkflowDraftArrow, other: WorkflowDraftArrow): boolean =>
  arrow.fromStepId === other.fromStepId &&
  arrow.toStepId === other.toStepId &&
  arrow.action === other.action;

// Drawing an arrow that is already there keeps one and takes the new condition.
function addArrow(draft: WorkflowDraft, arrow: WorkflowDraftArrow): WorkflowDraft {
  if (arrow.fromStepId === arrow.toStepId) return draft;

  const existing = draft.arrows.find((other) => sameRoute(other, arrow));
  if (existing) return editArrow(draft, existing.id, { condition: arrow.condition });

  return { ...draft, arrows: [...draft.arrows, arrow] };
}

const editArrow = (draft: WorkflowDraft, id: string, edit: ArrowEdit): WorkflowDraft => ({
  ...draft,
  arrows: draft.arrows.map((arrow) => (arrow.id === id ? { ...arrow, ...edit } : arrow)),
});

// A step goes with every arrow into or out of it.
export function removedBy(draft: WorkflowDraft, target: { stepId?: string; arrowId?: string }) {
  const removed: Removed = { steps: [], arrows: [] };
  draft.steps.forEach((step, index) => {
    if (step.id === target.stepId) removed.steps.push({ step, index });
  });
  draft.arrows.forEach((arrow, index) => {
    const touches = arrow.fromStepId === target.stepId || arrow.toStepId === target.stepId;
    if (arrow.id === target.arrowId || touches) removed.arrows.push({ arrow, index });
  });

  return removed;
}

function remove(draft: WorkflowDraft, removed: Removed): WorkflowDraft {
  const stepIds = new Set(removed.steps.map(({ step }) => step.id));
  const arrowIds = new Set(removed.arrows.map(({ arrow }) => arrow.id));

  return {
    steps: draft.steps.filter((step) => !stepIds.has(step.id)),
    arrows: draft.arrows.filter((arrow) => !arrowIds.has(arrow.id)),
  };
}

function insertAt<T extends { id: string }>(
  list: readonly T[],
  entries: ReadonlyArray<{ item: T; index: number }>,
): T[] {
  const result = [...list];
  for (const { item, index } of [...entries].sort((left, right) => left.index - right.index)) {
    if (!result.some((existing) => existing.id === item.id)) result.splice(index, 0, item);
  }

  return result;
}

// An arrow comes back only if both its steps are there.
function restore(draft: WorkflowDraft, removed: Removed): WorkflowDraft {
  const steps = insertAt(
    draft.steps,
    removed.steps.map(({ step, index }) => ({ item: step, index })),
  );
  const ids = new Set(steps.map((step) => step.id));
  const arrows = insertAt(
    draft.arrows,
    removed.arrows
      .filter(({ arrow }) => ids.has(arrow.fromStepId) && ids.has(arrow.toStepId))
      .map(({ arrow, index }) => ({ item: arrow, index })),
  );

  return { steps, arrows };
}

export function draftReducer(draft: WorkflowDraft, action: DraftAction): WorkflowDraft {
  switch (action.type) {
    case 'addStep':
      return addStep(draft, action.id, action.status);
    case 'moveStep':
      return editStep(draft, action.id, { x: action.x, y: action.y });
    case 'editStep':
      return editStep(draft, action.id, action.edit);
    case 'deleteStep':
      return remove(draft, removedBy(draft, { stepId: action.id }));
    case 'addArrow':
      return addArrow(draft, action.arrow);
    case 'editArrow':
      return editArrow(draft, action.id, action.edit);
    case 'deleteArrow':
      return remove(draft, removedBy(draft, { arrowId: action.id }));
    case 'restore':
      return restore(draft, action.removed);
    case 'reset':
      return action.draft;
  }
}
