import type { Status, WorkflowAction } from '@tracker/shared';
import { useRef, useState } from 'react';
import { newDraftId, routeTitle, suggestAction } from '../draftModel';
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

// The step after the one going, or the one before when it was the last, for focus to land on.
function neighbourOf(steps: ReadonlyArray<{ id: string }>, stepId: string): string | null {
  const index = steps.findIndex((step) => step.id === stepId);

  return steps[index + 1]?.id ?? steps[index - 1]?.id ?? null;
}

// Focus goes back where the person was: the handle or chip that opened a menu or the editor, or a
// card once what they were on is gone. `focusStep` is the canvas's, which knows the cards.
function useFocusReturn(focusStep: (stepId: string) => void) {
  const opener = useRef<HTMLElement | null>(null);

  return {
    remember: (element: HTMLElement | null | undefined) => {
      opener.current = element ?? null;
    },
    restore: (fallbackStepId?: string) => {
      const element = opener.current;
      opener.current = null;
      if (element?.isConnected) element.focus({ preventScroll: true });
      else if (fallbackStepId) focusStep(fallbackStepId);
    },
  };
}

// What the canvas does with a press: add a step, open an arrow's editor, commit or delete it.
export function useCanvasActions(
  editor: WorkflowEditor,
  statuses: readonly Status[],
  placeAt: (at: Point) => Point,
  focusStep: (stepId: string) => void,
) {
  const { draft, dispatch } = editor;
  const edits = useDraftEdits(editor);
  const focus = useFocusReturn(focusStep);
  const [editing, setEditing] = useState<ArrowEditing | null>(null);
  const [addedId, setAddedId] = useState<string | null>(null);
  const [pickingFrom, setPickingFrom] = useState<string | null>(null);
  const targetAnchor = useRef<HTMLElement | null>(null);
  const fromOf = (current: ArrowEditing | null) =>
    current?.kind === 'new'
      ? current.fromId
      : draft.arrows.find((arrow) => arrow.id === current?.arrowId)?.fromStepId;

  const finish = () => {
    setEditing(null);
    focus.restore(fromOf(editing));
  };

  const choose = (action: WorkflowAction, condition: string) => {
    if (editing?.kind === 'new') {
      edits.addArrow({ fromStepId: editing.fromId, toStepId: editing.toId, action, condition });
    } else if (editing) {
      dispatch({ type: 'editArrow', id: editing.arrowId, edit: { action, condition } });
    }

    finish();
  };

  const deleteArrow = (arrowId: string) => {
    const fromId = draft.arrows.find((arrow) => arrow.id === arrowId)?.fromStepId;
    setEditing(null);
    edits.deleteArrow(arrowId);
    focus.remember(null);
    if (fromId) focusStep(fromId);
  };

  const deleteStep = (stepId: string) => {
    const next = neighbourOf(draft.steps, stepId);
    edits.deleteStep(stepId);
    if (next) focusStep(next);
  };

  return {
    editing,
    addedId,
    pickingFrom,
    targetAnchor,
    addStep: (status: Status) => {
      const id = newDraftId('step');
      dispatch({ type: 'addStep', id, status });
      setAddedId(id);
    },
    choose,
    deleteArrow,
    deleteStep,
    pickTarget: (fromId: string, handle: HTMLElement) => {
      targetAnchor.current = handle;
      focus.remember(handle);
      setPickingFrom(fromId);
    },
    closePicker: () => setPickingFrom(null),
    connect: (fromId: string, toId: string, at: Point) =>
      setEditing({ kind: 'new', fromId, toId, place: placeAt(at) }),
    openArrow: (arrowId: string, at: Point, opener?: HTMLElement) => {
      focus.remember(opener);
      setEditing({ kind: 'edit', arrowId, place: placeAt(at) });
    },
    closeEditor: finish,
    editorModel: (): ArrowEditorModel | null => arrowEditorModel(editing, editor, statuses),
  };
}

function arrowEditorModel(
  editing: ArrowEditing | null,
  { draft }: WorkflowEditor,
  statuses: readonly Status[],
): ArrowEditorModel | null {
  if (!editing) return null;

  const stepOf = (stepId: string) => draft.steps.find((step) => step.id === stepId);
  if (editing.kind === 'new') {
    const from = stepOf(editing.fromId);
    const to = stepOf(editing.toId);

    return {
      id: `new-${editing.fromId}-${editing.toId}`,
      title: routeTitle(from, to),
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
    title: routeTitle(stepOf(arrow.fromStepId), stepOf(arrow.toStepId)),
    isNew: false,
    action: arrow.action,
    condition: arrow.condition,
    place: editing.place,
  };
}
