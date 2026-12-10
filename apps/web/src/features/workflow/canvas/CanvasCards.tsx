import type { Status } from '@tracker/shared';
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
  zoom: () => number;
  onMoved: (stepId: string) => void;
}

export function CanvasCards(props: CanvasCardsProps) {
  const { editor, statuses, connect, actions } = props;
  const { problem } = editor;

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
      connect={connect.bind}
      onDelete={actions.deleteStep}
      onPickTarget={actions.pickTarget}
      onMoved={props.onMoved}
    />
  ));
}
