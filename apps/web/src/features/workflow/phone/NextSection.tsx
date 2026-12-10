import {
  WORKFLOW_ACTION_LABELS,
  WORKFLOW_ACTIONS,
  WORKFLOW_CONDITION_MAX,
  type Status,
  type WorkflowAction,
  type WorkflowDraftStep,
} from '@tracker/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Icon, ListCard, ListRow } from '../../../components';
import { SwipeActions } from '../../../gestures';
import { ActionSheet } from '../../../overlays';
import {
  arrowTargets,
  moveLabel,
  movesFrom,
  stepName,
  targetName,
  type NextMove,
} from '../draftModel';
import type { useDraftEdits } from '../useDraftEdits';
import type { WorkflowEditor } from '../useWorkflowEditor';
import styles from './Phone.module.css';

interface NextSectionProps {
  editor: WorkflowEditor;
  statuses: readonly Status[];
  step: WorkflowDraftStep;
  edits: ReturnType<typeof useDraftEdits>;
}

// Adding a next step asks two things in turn, as iOS's action sheets do: the move, then where to.
type Asking = { kind: 'action' } | { kind: 'target'; action: WorkflowAction } | null;

function NextRow({
  move,
  editor,
  edits,
}: { move: NextMove } & Omit<NextSectionProps, 'statuses' | 'step'>) {
  const { arrow, target } = move;
  const label = moveLabel(arrow, target);
  const problem = editor.problem?.arrowId === arrow.id ? editor.problem.message : null;

  return (
    <SwipeActions
      trailing={[
        {
          label: 'Delete',
          icon: <Icon icon={Trash2} size={20} />,
          tone: 'danger',
          onTrigger: () => edits.deleteArrow(arrow.id),
        },
      ]}
    >
      <div className={styles.nextRow} data-problem={problem ? '' : undefined}>
        <span className={styles.nextLabel}>{label}</span>
        <input
          className={styles.whenInput}
          aria-label={`When to ${label}`}
          placeholder="When… (optional)"
          maxLength={WORKFLOW_CONDITION_MAX}
          autoComplete="off"
          value={arrow.condition}
          onChange={(event) =>
            editor.dispatch({
              type: 'editArrow',
              id: arrow.id,
              edit: { condition: event.target.value },
            })
          }
        />
        {problem && (
          <span role="alert" className={styles.rowProblem}>
            {problem}
          </span>
        )}
      </div>
    </SwipeActions>
  );
}

export function NextSection({ editor, statuses, step, edits }: NextSectionProps) {
  const [asking, setAsking] = useState<Asking>(null);
  const targets =
    asking?.kind === 'target' ? arrowTargets(editor.draft, statuses, step.id, asking.action) : [];

  return (
    <section className={styles.section} aria-label="Next">
      <h3 className={styles.sectionTitle}>Next</h3>
      <ListCard variant="group">
        {movesFrom(editor.draft, step.id).map((move) => (
          <NextRow key={move.arrow.id} move={move} editor={editor} edits={edits} />
        ))}
        <ListRow className={styles.addRow} onClick={() => setAsking({ kind: 'action' })}>
          <Plus size={20} aria-hidden="true" />
          Add next step
        </ListRow>
      </ListCard>
      <p className={styles.hint}>Swipe a move left to delete it.</p>
      <ActionSheet
        open={asking?.kind === 'action'}
        onClose={() => setAsking(null)}
        label="Add next step"
        caption={`What does an agent do at ${stepName(step)}?`}
        actions={WORKFLOW_ACTIONS.map((action) => ({
          label: WORKFLOW_ACTION_LABELS[action],
          onSelect: () => setAsking({ kind: 'target', action }),
        }))}
      />
      <ActionSheet
        open={asking?.kind === 'target'}
        onClose={() => setAsking(null)}
        label="Next step"
        caption={targets.length > 0 ? 'Which step does it lead to?' : 'No step is left to lead to.'}
        actions={targets.map((target) => ({
          label: targetName(step.id, target),
          onSelect: () => {
            if (asking?.kind === 'target') {
              edits.addArrow({ fromStepId: step.id, toStepId: target.id, action: asking.action });
            }

            setAsking(null);
          },
        }))}
      />
    </section>
  );
}
