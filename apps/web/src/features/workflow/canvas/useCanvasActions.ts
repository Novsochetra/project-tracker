import type { Status, WorkflowAction } from '@tracker/shared';
import { useRef, useState } from 'react';
import { newDraftId, stepName, suggestAction } from '../draftModel';
import { useDraftEdits } from '../useDraftEdits';
import type { WorkflowEditor } from '../useWorkflowEditor';
import type { Point } from './geometry';

// `place` is where the editor opens in the viewport, worked out when it opens.
export type ArrowEditing =
  | { kind: 'new'; fromId: string; toId: string; place: Point }
  | { kind: 'edit'; arrowId: string; place: Point };

export interface ArrowEditorModel {
  // Which arrow the editor is for, so another one opens with its own condition.
  id: string;
  title: string;
  isNew: boolean;
  action: WorkflowAction;
  condition: string;
  place: Point;
}

// What the canvas does with a press: add a step, open an arrow's editor, commit or delete it.
export function useCanvasActions(
  editor: WorkflowEditor,
  statuses: readonly Status[],
  placeAt: (at: Point) => Point,
) {
  const { draft, dispatch } = editor;
  const edits = useDraftEdits(draft, dispatch);
  const [editing, setEditing] = useState<ArrowEditing | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);
  const [pickingFrom, setPickingFrom] = useState<string | null>(null);
  const targetAnchor = useRef<HTMLElement | null>(null);
  const stepOf = (stepId: string) => draft.steps.find((step) => step.id === stepId);

  const addStep = (status: Status) => {
    const id = newDraftId('step');
    dispatch({ type: 'addStep', id, status });
    setAddedId(id);
  };

  const choose = (action: WorkflowAction, condition: string) => {
    if (editing?.kind === 'new') {
      edits.addArrow({ fromStepId: editing.fromId, toStepId: editing.toId, action, condition });
    } else if (editing) {
      dispatch({ type: 'editArrow', id: editing.arrowId, edit: { action, condition } });
    }

    setEditing(null);
  };

  const deleteArrow = (arrowId: string) => {
    setEditing(null);
    edits.deleteArrow(arrowId);
  };

  const pickTarget = (fromId: string, handle: HTMLElement) => {
    targetAnchor.current = handle;
    setPickingFrom(fromId);
  };

  return {
    editing,
    addedId,
    pickingFrom,
    targetAnchor,
    addStep,
    choose,
    deleteArrow,
    deleteStep: edits.deleteStep,
    pickTarget,
    closePicker: () => setPickingFrom(null),
    connect: (fromId: string, toId: string, at: Point) =>
      setEditing({ kind: 'new', fromId, toId, place: placeAt(at) }),
    openArrow: (arrowId: string, at: Point) =>
      setEditing({ kind: 'edit', arrowId, place: placeAt(at) }),
    closeEditor: () => setEditing(null),
    editorModel: (): ArrowEditorModel | null =>
      arrowEditorModel(editing, { draft, statuses, stepOf }),
  };
}

interface ModelContext {
  draft: WorkflowEditor['draft'];
  statuses: readonly Status[];
  stepOf: (stepId: string) => WorkflowEditor['draft']['steps'][number] | undefined;
}

function arrowEditorModel(
  editing: ArrowEditing | null,
  { draft, statuses, stepOf }: ModelContext,
): ArrowEditorModel | null {
  if (!editing) return null;

  if (editing.kind === 'new') {
    const from = stepOf(editing.fromId);
    const to = stepOf(editing.toId);

    return {
      id: `new-${editing.fromId}-${editing.toId}`,
      title: `${stepName(from)} → ${stepName(to)}`,
      isNew: true,
      action: suggestAction(statuses, from, to),
      condition: '',
      place: editing.place,
    };
  }

  const arrow = draft.arrows.find((candidate) => candidate.id === editing.arrowId);
  if (!arrow) return null;

  return {
    id: arrow.id,
    title: `${stepName(stepOf(arrow.fromStepId))} → ${stepName(stepOf(arrow.toStepId))}`,
    isNew: false,
    action: arrow.action,
    condition: arrow.condition,
    place: editing.place,
  };
}
