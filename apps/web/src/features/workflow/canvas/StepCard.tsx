import {
  WORKFLOW_STEP_INSTRUCTIONS_MAX,
  WORKFLOW_STEP_NAME_MAX,
  type Status,
  type WorkflowDraftStep,
} from '@tracker/shared';
import clsx from 'clsx';
import { Lock } from 'lucide-react';
import type { MotionValue } from 'motion/react';
import { memo, useEffect, useRef, type Dispatch, type KeyboardEvent } from 'react';
import { AutoTextarea } from '../../../components';
import type { DraftAction } from '../draftReducer';
import { stepName } from '../draftModel';
import { CardHeader } from './CardHeader';
import { GRID } from './geometry';
import styles from './StepCard.module.css';
import type { useConnect } from './useConnect';
import { useCardDrag } from './useCardDrag';

export interface StepCardProps {
  step: WorkflowDraftStep;
  status: Status | undefined;
  statuses: readonly Status[];
  done: boolean;
  problem: string | null;
  focusName: boolean;
  dropTarget: boolean;
  zoom: MotionValue<number>;
  dispatch: Dispatch<DraftAction>;
  measure: (element: HTMLElement | null) => (() => void) | undefined;
  connect: ReturnType<typeof useConnect>['bind'];
  onDelete: (stepId: string) => void;
  onPickTarget: (stepId: string, handle: HTMLElement) => void;
  onMoved: (stepId: string) => void;
}

const NUDGES: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

// Keys reach the card only while it has focus itself, not one of its fields.
function useCardKeys({
  step,
  dispatch,
  onDelete,
  onMoved,
}: Pick<StepCardProps, 'step' | 'dispatch' | 'onDelete' | 'onMoved'>) {
  return (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;

    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      onDelete(step.id);
      return;
    }

    const nudge = NUDGES[event.key];
    if (!nudge) return;

    event.preventDefault();
    const distance = event.shiftKey ? GRID * 5 : GRID;
    const [dx, dy] = nudge;
    dispatch({
      type: 'moveStep',
      id: step.id,
      x: step.x + dx * distance,
      y: step.y + dy * distance,
    });
    onMoved(step.id);
  };
}

export const StepCard = memo(function StepCard(props: StepCardProps) {
  const { step, status, statuses, done, problem, dispatch, measure, connect, onDelete } = props;
  const name = stepName(step);
  const drag = useCardDrag({ id: step.id, x: step.x, y: step.y, zoom: props.zoom, dispatch });
  const onKeyDown = useCardKeys({ step, dispatch, onDelete, onMoved: props.onMoved });

  return (
    // The card is a focusable group: Delete and the arrow keys act on it as a whole.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      ref={measure}
      role="group"
      aria-label={`Step ${name}`}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      data-canvas-item=""
      data-step-id={step.id}
      data-dragging={drag.dragging || undefined}
      data-target={props.dropTarget || undefined}
      data-problem={problem ? '' : undefined}
      className={styles.card}
      style={{ left: step.x, top: step.y }}
      onKeyDown={onKeyDown}
    >
      <CardHeader
        step={step}
        status={status}
        statuses={statuses}
        name={name}
        dispatch={dispatch}
        bind={drag.bind}
        onDelete={onDelete}
      />
      <CardFields
        step={step}
        done={done}
        problem={problem}
        focusName={props.focusName}
        dispatch={dispatch}
      />
      {!done && <span className={styles.inPort} aria-hidden="true" />}
      {!done && (
        <button
          type="button"
          className={styles.handle}
          aria-label={`Draw an arrow from ${name}`}
          {...connect(step.id)}
          onClick={(event) => props.onPickTarget(step.id, event.currentTarget)}
        />
      )}
    </div>
  );
});

interface CardFieldsProps {
  step: WorkflowDraftStep;
  done: boolean;
  problem: string | null;
  focusName: boolean;
  dispatch: Dispatch<DraftAction>;
}

function CardFields({ step, done, problem, focusName, dispatch }: CardFieldsProps) {
  const nameRef = useRef<HTMLInputElement>(null);
  const edit = (edit: { name?: string; instructions?: string }) =>
    dispatch({ type: 'editStep', id: step.id, edit });

  // A step just added has its name picked, ready to be typed over. The canvas pans to it; letting
  // focus scroll the viewport would shift the whole canvas off its pan.
  useEffect(() => {
    const input = nameRef.current;
    if (!focusName || !input) return;

    input.focus({ preventScroll: true });
    input.setSelectionRange(0, input.value.length);
  }, [focusName]);

  return (
    <div className={styles.body}>
      <input
        ref={nameRef}
        className={styles.name}
        aria-label="Step name"
        placeholder="Step name"
        maxLength={WORKFLOW_STEP_NAME_MAX}
        autoComplete="off"
        value={step.name}
        onChange={(event) => edit({ name: event.target.value })}
      />
      <AutoTextarea
        variant="inline"
        className={styles.instructions}
        aria-label="Instructions"
        placeholder="What an agent does at this step"
        maxLength={WORKFLOW_STEP_INSTRUCTIONS_MAX}
        value={step.instructions}
        onChange={(event) => edit({ instructions: event.target.value })}
      />
      {done && (
        <p className={styles.locked}>
          <Lock size={14} aria-hidden="true" />
          Only you move tickets here
        </p>
      )}
      {problem && (
        <p role="alert" className={clsx(styles.problem, 'fade-in')}>
          {problem}
        </p>
      )}
    </div>
  );
}
