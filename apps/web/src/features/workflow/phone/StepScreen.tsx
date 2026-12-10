import {
  WORKFLOW_STEP_INSTRUCTIONS_MAX,
  WORKFLOW_STEP_NAME_MAX,
  type Status,
  type WorkflowDraftStep,
} from '@tracker/shared';
import clsx from 'clsx';
import { Lock, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { AutoTextarea, Button, GroupedCard, SelectRow } from '../../../components';
import { ActionSheet } from '../../../overlays';
import { statusOptions } from '../../ticket/side/detailOptions';
import { concernsStep, isDoneStep, stepName } from '../draftModel';
import type { StepEdit } from '../draftReducer';
import { useDraftEdits } from '../useDraftEdits';
import type { WorkflowEditor } from '../useWorkflowEditor';
import { NextSection } from './NextSection';
import styles from './Phone.module.css';

interface StepScreenProps {
  editor: WorkflowEditor;
  statuses: readonly Status[];
  step: WorkflowDraftStep;
  onDeleted: () => void;
}

export function StepScreen({ editor, statuses, step, onDeleted }: StepScreenProps) {
  const { draft, problem } = editor;
  const edits = useDraftEdits(draft, editor.dispatch);
  const [confirming, setConfirming] = useState(false);
  const done = isDoneStep(step, statuses);
  const edit = (change: StepEdit) =>
    editor.dispatch({ type: 'editStep', id: step.id, edit: change });

  return (
    <>
      <GroupedCard>
        <label className={styles.nameRow}>
          <span className={styles.fieldLabel}>Name</span>
          <input
            className={styles.nameInput}
            placeholder="Step name"
            maxLength={WORKFLOW_STEP_NAME_MAX}
            autoComplete="off"
            value={step.name}
            onChange={(event) => edit({ name: event.target.value })}
          />
        </label>
        <SelectRow
          label="Status"
          options={statusOptions(statuses)}
          value={step.statusId}
          onChange={(statusId) => edit({ statusId })}
        />
      </GroupedCard>
      <GroupedCard className={styles.instructions}>
        <AutoTextarea
          className={styles.instructionsInput}
          aria-label="Instructions"
          placeholder="What an agent does at this step"
          maxLength={WORKFLOW_STEP_INSTRUCTIONS_MAX}
          value={step.instructions}
          onChange={(event) => edit({ instructions: event.target.value })}
        />
      </GroupedCard>
      {concernsStep(problem, draft, step.id) && (
        <p role="alert" className={clsx(styles.problem, 'fade-in')}>
          {problem?.message}
        </p>
      )}
      {done ? (
        <p className={styles.locked}>
          <Lock size={16} aria-hidden="true" />
          Only you move tickets here
        </p>
      ) : (
        <NextSection editor={editor} statuses={statuses} step={step} edits={edits} />
      )}
      <Button
        variant="text"
        tone="danger"
        icon={Trash2}
        className={styles.deleteStep}
        onClick={() => setConfirming(true)}
      >
        Delete step
      </Button>
      <ActionSheet
        open={confirming}
        onClose={() => setConfirming(false)}
        label="Delete step"
        caption={`Delete ${stepName(step)} and the arrows into and out of it?`}
        actions={[
          {
            label: 'Delete step',
            tone: 'danger',
            bold: true,
            onSelect: () => {
              setConfirming(false);
              onDeleted();
              edits.deleteStep(step.id);
            },
          },
        ]}
      />
    </>
  );
}
