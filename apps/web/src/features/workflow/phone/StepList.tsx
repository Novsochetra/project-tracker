import { sortStatuses, type Status } from '@tracker/shared';
import { ChevronRight, CircleAlert, Plus } from 'lucide-react';
import { useState } from 'react';
import { ListCard, ListRow, StatusGlyph } from '../../../components';
import { ActionSheet } from '../../../overlays';
import { concernsStep, newDraftId, statusOf, stepName, stepsInStatusOrder } from '../draftModel';
import type { WorkflowEditor } from '../useWorkflowEditor';
import styles from './Phone.module.css';

export const WORKFLOW_HELP =
  'Agents follow these steps. Each step says what to do there and which moves lead on from it.';

interface StepListProps {
  editor: WorkflowEditor;
  statuses: readonly Status[];
  onOpenStep: (stepId: string) => void;
}

// The phone edits the graph as a list: wiring boxes at 375px is fiddly (docs/architecture.md §1.20).
export function StepList({ editor, statuses, onOpenStep }: StepListProps) {
  const { draft, problem } = editor;
  const [adding, setAdding] = useState(false);

  const add = (status: Status) => {
    const id = newDraftId('step');
    editor.dispatch({ type: 'addStep', id, status });
    onOpenStep(id);
  };

  return (
    <>
      <p className={styles.help}>{WORKFLOW_HELP}</p>
      <ListCard variant="group">
        {stepsInStatusOrder(draft.steps, statuses).map((step) => {
          const status = statusOf(statuses, step.statusId);

          return (
            <ListRow key={step.id} onClick={() => onOpenStep(step.id)}>
              {status && (
                <StatusGlyph category={status.category} color={status.color} animated={false} />
              )}
              <span className={styles.rowText}>
                <span className={styles.rowTitle}>{stepName(step)}</span>
                {/* A step named as its status needs no second line. */}
                {stepName(step) !== status?.name && (
                  <span className={styles.rowCaption}>{status?.name ?? 'No status'}</span>
                )}
              </span>
              {concernsStep(problem, draft, step.id) && (
                <CircleAlert
                  size={18}
                  className={styles.alert}
                  role="img"
                  aria-label="Needs a fix"
                />
              )}
              <ChevronRight size={18} className={styles.chevron} aria-hidden="true" />
            </ListRow>
          );
        })}
        <ListRow className={styles.addRow} onClick={() => setAdding(true)}>
          <Plus size={20} aria-hidden="true" />
          Add step
        </ListRow>
      </ListCard>
      <ActionSheet
        open={adding}
        onClose={() => setAdding(false)}
        label="Add step"
        caption="Which status is the new step in?"
        actions={sortStatuses(statuses).map((status) => ({
          label: status.name,
          onSelect: () => {
            setAdding(false);
            add(status);
          },
        }))}
      />
    </>
  );
}
