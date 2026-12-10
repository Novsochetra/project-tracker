import type { Status, WorkflowDraft } from '@tracker/shared';
import type { RefObject } from 'react';
import { ColorMark, Dropdown } from '../../../components';
import { arrowTargets, statusOf, targetName } from '../draftModel';
import styles from './Canvas.module.css';

interface TargetMenuProps {
  fromId: string | null;
  anchorRef: RefObject<HTMLElement | null>;
  draft: WorkflowDraft;
  statuses: readonly Status[];
  onPick: (fromId: string, toId: string) => void;
  onClose: () => void;
}

// A click (or Enter) on an output handle draws an arrow without dragging: pick the step it leads to.
export function TargetMenu({
  fromId,
  anchorRef,
  draft,
  statuses,
  onPick,
  onClose,
}: TargetMenuProps) {
  const options = fromId
    ? arrowTargets(draft, statuses, fromId).map((step) => ({
        value: step.id,
        label: targetName(fromId, step),
        icon: (
          <ColorMark color={statusOf(statuses, step.statusId)?.color} className={styles.menuMark} />
        ),
      }))
    : [];

  return (
    <Dropdown
      open={fromId !== null}
      anchorRef={anchorRef}
      label="Draw an arrow to"
      options={options}
      value={null}
      onSelect={(toId) => {
        if (fromId) onPick(fromId, toId);
      }}
      onClose={onClose}
    />
  );
}
