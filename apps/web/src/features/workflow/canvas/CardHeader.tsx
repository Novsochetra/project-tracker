import type { Status, WorkflowDraftStep } from '@tracker/shared';
import { ChevronDown, Trash2 } from 'lucide-react';
import { useRef, useState, type Dispatch } from 'react';
import { ColorMark, Dropdown } from '../../../components';
import { statusOptions } from '../../ticket/side/detailOptions';
import type { DraftAction } from '../draftReducer';
import styles from './StepCard.module.css';
import type { useCardDrag } from './useCardDrag';

interface CardHeaderProps {
  step: WorkflowDraftStep;
  status: Status | undefined;
  statuses: readonly Status[];
  name: string;
  dispatch: Dispatch<DraftAction>;
  bind: ReturnType<typeof useCardDrag>['bind'];
  onDelete: (stepId: string) => void;
}

// The header is where a card is dragged; its status and delete buttons keep their own presses.
export function CardHeader({
  step,
  status,
  statuses,
  name,
  dispatch,
  bind,
  onDelete,
}: CardHeaderProps) {
  const statusRef = useRef<HTMLButtonElement>(null);
  const [picking, setPicking] = useState(false);

  return (
    <div className={styles.header} {...bind()}>
      <ColorMark color={status?.color} className={styles.mark} />
      <button
        ref={statusRef}
        type="button"
        className={styles.status}
        aria-label={`Status: ${status?.name ?? 'none'}`}
        aria-haspopup="listbox"
        aria-expanded={picking}
        onClick={() => setPicking((open) => !open)}
      >
        <span className={styles.statusName}>{status?.name ?? 'Pick a status'}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={styles.delete}
        aria-label={`Delete ${name}`}
        onClick={() => onDelete(step.id)}
      >
        <Trash2 size={16} aria-hidden="true" />
      </button>
      <Dropdown
        open={picking}
        anchorRef={statusRef}
        label="Status"
        options={statusOptions(statuses)}
        value={step.statusId}
        onSelect={(statusId) => dispatch({ type: 'editStep', id: step.id, edit: { statusId } })}
        onClose={() => setPicking(false)}
      />
    </div>
  );
}
