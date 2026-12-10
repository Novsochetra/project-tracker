import {
  validateWorkflow,
  type Status,
  type Workflow,
  type WorkflowDraft,
  type WorkflowProblem,
} from '@tracker/shared';
import { useMemo, useReducer, useState, type Dispatch } from 'react';
import { errorMessage, isStaleEdit } from '../../api';
import { useSaveWorkflow } from '../../api/hooks/workflow';
import { playSound } from '../../sound';
import { draftChanged, draftOf, saveInput } from './draftModel';
import { draftReducer, type DraftAction } from './draftReducer';
import { useUndoToasts } from './useUndoToasts';

interface Base {
  version: number;
  draft: WorkflowDraft;
}

export interface WorkflowEditor {
  ready: boolean;
  draft: WorkflowDraft;
  dispatch: Dispatch<DraftAction>;
  problem: WorkflowProblem | null;
  dirty: boolean;
  pending: boolean;
  stale: boolean;
  error: string | null;
  save: () => void;
  reload: () => void;
  offerUndo: (text: string, undo: () => void) => void;
  dismissUndo: () => void;
}

export interface RefetchResult {
  isSuccess: boolean;
  data?: Workflow | undefined;
}

interface EditorOptions {
  projectKey: string;
  // The workflow as read since the sheet opened, or undefined until then.
  workflow: Workflow | undefined;
  statuses: readonly Status[];
  refetch: () => Promise<RefetchResult>;
  onSaved: () => void;
}

const EMPTY: WorkflowDraft = { steps: [], arrows: [] };

export function useWorkflowEditor(options: EditorOptions): WorkflowEditor {
  const { projectKey, workflow, statuses } = options;
  const [base, setBase] = useState<Base | null>(null);
  const [draft, dispatch] = useReducer(draftReducer, EMPTY);
  const mutation = useSaveWorkflow();
  const undoToasts = useUndoToasts();

  const start = (saved: Workflow) => {
    const next = { version: saved.version, draft: draftOf(saved) };
    setBase(next);
    dispatch({ type: 'reset', draft: next.draft });
  };

  // The draft starts from the first fresh read; later reads (another save's change event) leave
  // it alone, and the version it holds makes a save over them answer stale.
  if (base === null && workflow) start(workflow);

  const problem = useMemo(
    () => (base ? validateWorkflow(draft, statuses) : null),
    [base, draft, statuses],
  );
  const dirty = useMemo(() => base !== null && draftChanged(base.draft, draft), [base, draft]);

  const save = () => {
    if (!base || problem || mutation.isPending) return;

    undoToasts.dismissAll();
    mutation.mutate(
      { projectKey, input: saveInput(base.version, draft) },
      {
        onSuccess: () => {
          playSound('sent');
          options.onSaved();
        },
      },
    );
  };

  // A failed read keeps the draft: starting over from the copy it had would only be stale again.
  const reload = () => {
    mutation.reset();
    void options.refetch().then((result) => {
      if (result.isSuccess && result.data) start(result.data);
    });
  };

  return {
    ready: base !== null,
    draft,
    dispatch,
    problem,
    dirty,
    pending: mutation.isPending,
    stale: isStaleEdit(mutation.error),
    error: mutation.error && !isStaleEdit(mutation.error) ? errorMessage(mutation.error) : null,
    save,
    reload,
    offerUndo: undoToasts.offer,
    dismissUndo: undoToasts.dismissAll,
  };
}
