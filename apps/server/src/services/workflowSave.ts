import type { WorkflowDraft } from '@tracker/shared';
import type { WorkflowArrowRow, WorkflowStepRow } from '../db/workflowTables';

export interface SavedGraph {
  steps: readonly WorkflowStepRow[];
  arrows: readonly WorkflowArrowRow[];
}

export interface SaveContext {
  projectId: string;
  now: number;
  newId: () => string;
}

export interface SavePlan {
  kept: WorkflowStepRow[];
  added: WorkflowStepRow[];
  removedIds: string[];
  arrows: WorkflowArrowRow[];
}

// An id is kept only when it is already one of this project's: any other id from the client could
// be another project's row, so it gets a fresh one, and the arrows follow their steps' new ids.
function idsFor(
  sent: readonly { id: string }[],
  own: readonly { id: string }[],
  newId: () => string,
) {
  const owned = new Set(own.map((row) => row.id));

  return new Map(sent.map((row) => [row.id, owned.has(row.id) ? row.id : newId()]));
}

export function planWorkflowSave(
  draft: WorkflowDraft,
  saved: SavedGraph,
  context: SaveContext,
): SavePlan {
  const stepIds = idsFor(draft.steps, saved.steps, context.newId);
  const arrowIds = idsFor(draft.arrows, saved.arrows, context.newId);
  const createdAt = new Map(saved.steps.map((step) => [step.id, step.createdAt]));
  const steps = draft.steps.map((step, position) => {
    const id = stepIds.get(step.id)!;

    return {
      id,
      projectId: context.projectId,
      statusId: step.statusId,
      name: step.name.trim(),
      instructions: step.instructions.trim(),
      x: step.x,
      y: step.y,
      position,
      createdAt: createdAt.get(id) ?? context.now,
    };
  });
  // validateWorkflow has checked that every arrow joins two of the draft's steps.
  const arrows = draft.arrows.map((arrow, position) => ({
    id: arrowIds.get(arrow.id)!,
    projectId: context.projectId,
    fromStepId: stepIds.get(arrow.fromStepId)!,
    toStepId: stepIds.get(arrow.toStepId)!,
    action: arrow.action,
    condition: arrow.condition.trim(),
    position,
  }));
  const keptIds = new Set(steps.map((step) => step.id));

  return {
    kept: steps.filter((step) => createdAt.has(step.id)),
    added: steps.filter((step) => !createdAt.has(step.id)),
    removedIds: saved.steps.map((step) => step.id).filter((id) => !keptIds.has(id)),
    arrows,
  };
}
