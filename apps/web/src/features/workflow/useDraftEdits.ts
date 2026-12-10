import type { WorkflowAction } from '@tracker/shared';
import { haptic } from '../../gestures/haptics';
import { playSound } from '../../sound';
import { newDraftId, stepName } from './draftModel';
import { removedBy } from './draftReducer';
import type { WorkflowEditor } from './useWorkflowEditor';

export interface NewArrow {
  fromStepId: string;
  toStepId: string;
  action: WorkflowAction;
  condition?: string;
}

// Deleting a step or an arrow happens at once and offers Undo (ui-guidelines: Words), which puts
// back what went, its arrows too, where it stood.
export function useDraftEdits({ draft, dispatch, offerUndo }: WorkflowEditor) {
  const deleteStep = (stepId: string) => {
    const step = draft.steps.find((candidate) => candidate.id === stepId);
    if (!step) return;

    const removed = removedBy(draft, { stepId });
    dispatch({ type: 'deleteStep', id: stepId });
    offerUndo(`${stepName(step)} deleted`, () => dispatch({ type: 'restore', removed }));
  };

  const deleteArrow = (arrowId: string) => {
    const removed = removedBy(draft, { arrowId });
    dispatch({ type: 'deleteArrow', id: arrowId });
    playSound('disconnect');
    offerUndo('Arrow deleted', () => dispatch({ type: 'restore', removed }));
  };

  const addArrow = ({ condition = '', ...arrow }: NewArrow) => {
    dispatch({ type: 'addArrow', arrow: { id: newDraftId('arrow'), ...arrow, condition } });
    playSound('connect');
    haptic('light');
  };

  return { deleteStep, deleteArrow, addArrow };
}
