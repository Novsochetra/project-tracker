import type { Status } from '@tracker/shared';
import type { MotionValue } from 'motion/react';
import { useMemo } from 'react';
import { useLatest } from '../../../lib/useLatest';
import { statusOf } from '../draftModel';
import type { WorkflowEditor } from '../useWorkflowEditor';
import { StepCard } from './StepCard';
import type { useCanvasActions } from './useCanvasActions';
import type { useConnect } from './useConnect';

interface CanvasCardsProps {
  editor: WorkflowEditor;
  statuses: readonly Status[];
  doneIds: ReadonlySet<string>;
  measure: (element: HTMLElement | null) => (() => void) | undefined;
  connect: ReturnType<typeof useConnect>;
  actions: ReturnType<typeof useCanvasActions>;
  zoom: MotionValue<number>;
  onMoved: (stepId: string) => void;
}

// A drag moves one card a frame; the others keep their props, callbacks included, so they skip
// the render.
function useCardCallbacks({ connect, actions, onMoved }: CanvasCardsProps) {
  const latest = useLatest({ connect, actions, onMoved });

  return useMemo(
    () => ({
      connect: (stepId: string) => latest.current.connect.bind(stepId),
      onDelete: (stepId: string) => latest.current.actions.deleteStep(stepId),
      onPickTarget: (stepId: string, handle: HTMLElement) => {
        const { connect: current, actions: canvas } = latest.current;
        if (!current.justDragged()) canvas.pickTarget(stepId, handle);
      },
      onMoved: (stepId: string) => latest.current.onMoved(stepId),
    }),
    [latest],
  );
}

export function CanvasCards(props: CanvasCardsProps) {
  const { editor, statuses, connect, actions } = props;
  const { problem } = editor;
  const callbacks = useCardCallbacks(props);

  return editor.draft.steps.map((step) => (
    <StepCard
      key={step.id}
      step={step}
      status={statusOf(statuses, step.statusId)}
      statuses={statuses}
      done={props.doneIds.has(step.id)}
      problem={problem?.stepId === step.id ? problem.message : null}
      focusName={actions.addedId === step.id}
      dropTarget={connect.pending?.targetId === step.id}
      zoom={props.zoom}
      dispatch={editor.dispatch}
      measure={props.measure}
      {...callbacks}
    />
  ));
}
