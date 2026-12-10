import type { WorkflowAction, WorkflowDraft } from '@tracker/shared';
import type { Dispatch } from 'react';
import { useToast } from '../../components';
import { playSound } from '../../sound';
import { newDraftId, stepName } from './draftModel';
import { removedBy, type DraftAction } from './draftReducer';

export interface NewArrow {
  fromStepId: string;
  toStepId: string;
  action: WorkflowAction;
  condition?: string;
}

// Deleting a step or an arrow happens at once and offers Undo (ui-guidelines: Words), which puts
// back what went, its arrows too, where it stood.
export function useDraftEdits(draft: WorkflowDraft, dispatch: Dispatch<DraftAction>) {
  const toast = useToast();

  const deleteStep = (stepId: string) => {
    const step = draft.steps.find((candidate) => candidate.id === stepId);
    if (!step) return;

    const removed = removedBy(draft, { stepId });
    dispatch({ type: 'deleteStep', id: stepId });
    toast.show(`${stepName(step)} deleted`, {
      undo: () => dispatch({ type: 'restore', removed }),
    });
  };

  const deleteArrow = (arrowId: string) => {
    const removed = removedBy(draft, { arrowId });
    dispatch({ type: 'deleteArrow', id: arrowId });
    playSound('disconnect');
    toast.show('Arrow deleted', { undo: () => dispatch({ type: 'restore', removed }) });
  };

  const addArrow = ({ condition = '', ...arrow }: NewArrow) => {
    dispatch({ type: 'addArrow', arrow: { id: newDraftId('arrow'), ...arrow, condition } });
    playSound('connect');
  };

  return { deleteStep, deleteArrow, addArrow };
}
