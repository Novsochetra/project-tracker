import {
  validateWorkflow,
  type Status,
  type Workflow,
  type WorkflowDraft,
  type WorkflowProblem,
} from '@tracker/shared';
import { useReducer, useState, type Dispatch } from 'react';
import { errorMessage, isStaleEdit } from '../../api';
import { useSaveWorkflow } from '../../api/hooks/workflow';
import { playSound } from '../../sound';
import { draftChanged, draftOf, saveInput } from './draftModel';
import { draftReducer, type DraftAction } from './draftReducer';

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
}

interface EditorOptions {
  projectKey: string;
  workflow: Workflow | undefined;
  statuses: readonly Status[];
  refetch: () => Promise<{ data?: Workflow | undefined }>;
  onSaved: () => void;
}

const EMPTY: WorkflowDraft = { steps: [], arrows: [] };

export function useWorkflowEditor(options: EditorOptions): WorkflowEditor {
  const { projectKey, workflow, statuses } = options;
  const [base, setBase] = useState<Base | null>(null);
  const [draft, dispatch] = useReducer(draftReducer, EMPTY);
  const mutation = useSaveWorkflow();

  const start = (saved: Workflow) => {
    const next = { version: saved.version, draft: draftOf(saved) };
    setBase(next);
    dispatch({ type: 'reset', draft: next.draft });
  };

  // The draft starts from the first copy read; later reads (another save's change event) leave
  // it alone, and the version it holds makes a save over them answer stale.
  if (base === null && workflow) start(workflow);

  const problem = base ? validateWorkflow(draft, statuses) : null;
  const dirty = base !== null && draftChanged(base.draft, draft);

  const save = () => {
    if (!base || problem || mutation.isPending) return;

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

  const reload = () => {
    mutation.reset();
    void options.refetch().then(({ data }) => {
      if (data) start(data);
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
  };
}
