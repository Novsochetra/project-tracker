import clsx from 'clsx';
import { Check } from 'lucide-react';
import { m } from 'motion/react';
import { useCallback, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTapShield } from '../lib/clickShield';
import { MotionScope } from '../lib/MotionScope';
import { useLatest } from '../lib/useLatest';
import { useSheetSound } from '../sound';
import styles from './ActionSheet.module.css';
import { actionSheetContent } from './actionSheetContent';
import { useActionSheetMotion } from './useActionSheetMotion';
import { useCloseHold } from './useCloseHold';
import { useOverlayBehavior } from './useOverlayBehavior';
import { usePresence } from './usePresence';
import { useRowPeek } from './useRowPeek';

export interface ActionSheetAction {
  label: string;
  tone?: 'danger';
  bold?: boolean;
  // The choice in use among rows that pick one, marked with a check as an iOS menu marks it.
  checked?: boolean;
  onSelect: () => void;
}

export interface ActionSheetProps {
  open: boolean;
  onClose: () => void;
  label: string;
  caption?: ReactNode;
  actions: ActionSheetAction[];
  cancelLabel?: string;
  holdOnClose?: boolean;
  // Once the sheet has left the screen, for an action whose result takes away what holds the sheet.
  onClosed?: () => void;
}

function ActionSheetPanel(props: ActionSheetProps & { onExited: () => void }) {
  const { open, onClose, label, caption, actions, cancelLabel = 'Cancel', onExited } = props;
  useSheetSound(open, { onClose: false });
  const panelRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const content = actionSheetContent(caption, actions);
  useRowPeek(cardRef, content);
  const values = useActionSheetMotion({ open, onClose, onExited, panelRef, cardRef });
  const trapKeys = useOverlayBehavior({ active: open, panelRef, onClose, focusInitial: false });
  // A tap opens the sheet, which slides up under the finger, or turns it into its next step, whose
  // row can take the tapped row's place (a delete confirm), so a double tap's second tap would
  // press the row that just arrived. Cancel stays where it was and keeps taking taps.
  const shield = useTapShield(open && content);
  const closeHold = useCloseHold(open, props.holdOnClose);

  return (
    <div className={styles.overlay} inert={!open} data-action-sheet="" {...closeHold}>
      <m.button
        type="button"
        tabIndex={-1}
        aria-label="Close"
        className={styles.scrim}
        style={{ opacity: values.scrim }}
        onClick={onClose}
      />
      <m.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={styles.sheet}
        style={{ y: values.y, opacity: values.opacity }}
        onKeyDown={trapKeys}
      >
        <div ref={cardRef} role="presentation" className={styles.card} {...shield}>
          {caption !== undefined && (
            <div key={typeof caption === 'string' ? caption : undefined} className={styles.caption}>
              {caption}
            </div>
          )}
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              className={clsx(
                styles.row,
                'ring-inside',
                action.tone === 'danger' && styles.danger,
                action.bold && styles.bold,
              )}
              aria-current={action.checked || undefined}
              onClick={action.onSelect}
            >
              {action.label}
              {action.checked && (
                <Check className={styles.check} size={20} aria-hidden="true" focusable="false" />
              )}
            </button>
          ))}
        </div>
        <button type="button" className={clsx(styles.cancel, 'ring-inside')} onClick={onClose}>
          {cancelLabel}
        </button>
      </m.div>
    </div>
  );
}

// Selecting an action leaves the sheet open, so the owner can swap the actions or close it.
export function ActionSheet(props: ActionSheetProps) {
  const { mounted, onExited } = usePresence(props.open);
  // Kept out of the exit's dependencies, so a render while the sheet leaves doesn't restart it.
  const onClosed = useLatest(props.onClosed);
  const exited = useCallback(() => {
    onExited();
    onClosed.current?.();
  }, [onExited, onClosed]);
  if (!mounted) return null;

  return createPortal(
    <MotionScope>
      <ActionSheetPanel {...props} onExited={exited} />
    </MotionScope>,
    document.body,
  );
}
