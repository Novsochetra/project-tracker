import {
  WORKFLOW_ACTION_LABELS,
  WORKFLOW_ACTIONS,
  WORKFLOW_CONDITION_MAX,
  type WorkflowAction,
} from '@tracker/shared';
import { Check, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { Point } from './geometry';
import styles from './ArrowEditor.module.css';

export interface ArrowEditorProps {
  title: string;
  isNew: boolean;
  action: WorkflowAction;
  condition: string;
  place: Point;
  onChoose: (action: WorkflowAction, condition: string) => void;
  onDelete: () => void;
  onClose: () => void;
}

// Asks for a new arrow's action and "When…" condition, or changes or deletes an arrow. Choosing an
// action is the commit; Escape leaves without one.
export function ArrowEditor(props: ArrowEditorProps) {
  const { isNew, action, place, onChoose, onClose } = props;
  const [condition, setCondition] = useState(props.condition);
  const chosenRef = useRef<HTMLButtonElement>(null);
  useEffect(() => chosenRef.current?.focus({ preventScroll: true }), []);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;

    event.preventDefault();
    onClose();
  };

  return (
    // Escape closes only this: the sheet leaves an Escape alone once it is handled.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      role="dialog"
      aria-label={isNew ? 'New arrow' : 'Edit arrow'}
      className={styles.editor}
      style={{ left: place.x, top: place.y }}
      data-canvas-item=""
      onKeyDown={onKeyDown}
    >
      <p className={styles.title}>{props.title}</p>
      <input
        className={styles.condition}
        aria-label="When"
        placeholder="When… (optional)"
        maxLength={WORKFLOW_CONDITION_MAX}
        autoComplete="off"
        value={condition}
        onChange={(event) => setCondition(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') onChoose(action, condition);
        }}
      />
      <div role="group" aria-label="Action" className={styles.actions}>
        {WORKFLOW_ACTIONS.map((option) => (
          <button
            key={option}
            ref={option === action ? chosenRef : undefined}
            type="button"
            className={styles.option}
            aria-pressed={option === action}
            onClick={() => onChoose(option, condition)}
          >
            {WORKFLOW_ACTION_LABELS[option]}
            {option === action && <Check size={16} className={styles.check} aria-hidden="true" />}
          </button>
        ))}
      </div>
      {!isNew && (
        <button type="button" className={styles.remove} onClick={props.onDelete}>
          <Trash2 size={16} aria-hidden="true" />
          Delete arrow
        </button>
      )}
    </div>
  );
}
