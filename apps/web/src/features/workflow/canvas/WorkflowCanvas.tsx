import type { Status } from '@tracker/shared';
import { m } from 'motion/react';
import { useEffect, type PointerEvent } from 'react';
import { useLatest } from '../../../lib/useLatest';
import { stepName } from '../draftModel';
import type { WorkflowEditor } from '../useWorkflowEditor';
import { ArrowEditor } from './ArrowEditor';
import { ArrowLayer } from './ArrowLayer';
import styles from './Canvas.module.css';
import { CanvasCards } from './CanvasCards';
import { CanvasToolbar } from './CanvasToolbar';
import { TargetMenu } from './TargetMenu';
import { useCanvasActions } from './useCanvasActions';
import { useCanvasLayout } from './useCanvasLayout';
import { useConnect } from './useConnect';

interface WorkflowCanvasProps {
  editor: WorkflowEditor;
  statuses: readonly Status[];
}

// A press on the background, not on a card or arrow, closes an open arrow editor.
const onBackground = (event: PointerEvent) =>
  !(event.target instanceof Element && event.target.closest('[data-canvas-item]'));

// Brings a new step's card into sight once it has a place.
function useShowAdded(show: (stepId: string) => void, addedId: string | null) {
  const latest = useLatest(show);
  useEffect(() => {
    if (addedId) latest.current(addedId);
  }, [addedId, latest]);
}

export function WorkflowCanvas({ editor, statuses }: WorkflowCanvasProps) {
  const { draft, problem } = editor;
  const { viewportRef, view, focus, boxOf, doneIds, measure, showStep, placeAt, targets } =
    useCanvasLayout(editor, statuses);
  const actions = useCanvasActions(editor, statuses, placeAt, focus.focusStep);
  const connect = useConnect({ view, targets, onConnect: actions.connect });
  useShowAdded(showStep, actions.addedId);
  const model = actions.editorModel();

  return (
    <div className={styles.canvas}>
      <CanvasToolbar statuses={statuses} view={view} onAddStep={actions.addStep} />
      <div
        ref={viewportRef}
        role="group"
        aria-label="Workflow canvas"
        className={styles.viewport}
        {...focus.handlers}
        onPointerDown={(event) => {
          if (onBackground(event)) actions.closeEditor();
        }}
      >
        <m.div
          className={styles.layer}
          style={{ x: view.x, y: view.y, scale: view.zoom, originX: 0, originY: 0 }}
        >
          <ArrowLayer
            arrows={draft.arrows}
            boxOf={boxOf}
            nameOf={(stepId) => stepName(draft.steps.find((step) => step.id === stepId))}
            problem={problem}
            pending={connect.pending}
            openId={actions.editing?.kind === 'edit' ? actions.editing.arrowId : null}
            onOpen={actions.openArrow}
            onDelete={actions.deleteArrow}
          />
          <CanvasCards
            editor={editor}
            statuses={statuses}
            doneIds={doneIds}
            measure={measure}
            connect={connect}
            actions={actions}
            zoom={view.zoom}
            onMoved={showStep}
          />
        </m.div>
        {model && (
          <ArrowEditor
            key={model.id}
            {...model}
            onChoose={actions.choose}
            onDelete={() => {
              if (actions.editing?.kind === 'edit') actions.deleteArrow(actions.editing.arrowId);
            }}
            onClose={actions.closeEditor}
          />
        )}
      </div>
      <TargetMenu
        fromId={actions.pickingFrom}
        anchorRef={actions.targetAnchor}
        draft={draft}
        statuses={statuses}
        onPick={(fromId, toId) => {
          const box = boxOf(toId);
          actions.connect(fromId, toId, box ? { x: box.x, y: box.y } : { x: 0, y: 0 });
        }}
        onClose={actions.closePicker}
      />
    </div>
  );
}
