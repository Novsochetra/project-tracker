import { projectDisplayName, sortStatuses } from '@tracker/shared';
import { useMemo, useState } from 'react';
import { isFresh, useFreshBoard, useFreshWorkflow } from '../../api/hooks/workflow';
import type { SheetProps } from '../../app/sheets/types';
import { useIsPhone } from '../../lib/media';
import { Sheet, SheetActionButton, SheetCancelButton } from '../../overlays';
import { WorkflowCanvas } from './canvas/WorkflowCanvas';
import { BackButton } from './phone/BackButton';
import { WorkflowPhoneEditor } from './phone/WorkflowPhoneEditor';
import { useWorkflowEditor, type WorkflowEditor } from './useWorkflowEditor';
import { WorkflowLoading } from './WorkflowLoading';
import { WorkflowNotice } from './WorkflowNotice';
import styles from './WorkflowSheet.module.css';

type WorkflowSheetProps = SheetProps & { projectKey: string };

export function WorkflowSheet({ open, onClose, projectKey }: WorkflowSheetProps) {
  const isPhone = useIsPhone();
  const board = useFreshBoard(projectKey);
  const workflow = useFreshWorkflow(projectKey);
  const statuses = useMemo(() => sortStatuses(board.data?.statuses ?? []), [board.data]);
  const editor = useWorkflowEditor({
    projectKey,
    workflow: isFresh(board) && isFresh(workflow) ? workflow.data : undefined,
    statuses,
    refetch: () => workflow.refetch(),
    onSaved: onClose,
  });
  const [openStepId, setOpenStepId] = useState<string | null>(null);
  const stepOpen = isPhone && openStepId !== null;
  const close = () => {
    editor.dismissUndo();
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      label="Workflow"
      title="Workflow"
      subtitle={board.data && projectDisplayName(board.data.project)}
      size={isPhone ? 'form' : 'wide'}
      left={stepOpen ? <BackButton onClick={() => setOpenStepId(null)} /> : <SheetCancelButton />}
      right={<SaveButton editor={editor} />}
      dirty={editor.dirty}
    >
      <div className={isPhone ? styles.phoneBody : styles.body}>
        <WorkflowNotice editor={editor} />
        {!editor.ready ? (
          <WorkflowLoading queries={[board, workflow]} />
        ) : isPhone ? (
          <WorkflowPhoneEditor
            editor={editor}
            statuses={statuses}
            openStepId={openStepId}
            onOpenStep={setOpenStepId}
          />
        ) : (
          <WorkflowCanvas editor={editor} statuses={statuses} />
        )}
      </div>
    </Sheet>
  );
}

function SaveButton({ editor }: { editor: WorkflowEditor }) {
  return (
    <SheetActionButton
      disabled={!editor.dirty || editor.problem !== null || editor.pending}
      onClick={editor.save}
    >
      Save
    </SheetActionButton>
  );
}
