import type { Status } from '@tracker/shared';
import { m } from 'motion/react';
import { useEffect, useRef, type PointerEvent } from 'react';
import { useLatest } from '../../../lib/useLatest';
import { isDoneStep, stepName } from '../draftModel';
import type { WorkflowEditor } from '../useWorkflowEditor';
import { ArrowEditor } from './ArrowEditor';
import { ArrowLayer } from './ArrowLayer';
import styles from './Canvas.module.css';
import { CanvasCards } from './CanvasCards';
import { CanvasToolbar } from './CanvasToolbar';
import { CARD_HEIGHT, CARD_WIDTH, type Point } from './geometry';
import { TargetMenu } from './TargetMenu';
import { useCanvasActions } from './useCanvasActions';
import { useCanvasView } from './useCanvasView';
import { useCardHeights } from './useCardHeights';
import { useConnect, type CardBox } from './useConnect';
import { ARROW_EDITOR_SIZE, panelPlace, toViewport } from './view';

interface WorkflowCanvasProps {
  editor: WorkflowEditor;
  statuses: readonly Status[];
}

// A press on the background, not on a card or arrow, closes an open arrow editor.
const onBackground = (event: PointerEvent) =>
  !(event.target instanceof Element && event.target.closest('[data-canvas-item]'));

function useCards(editor: WorkflowEditor, statuses: readonly Status[]) {
  const { heights, measure } = useCardHeights();
  const cards: CardBox[] = editor.draft.steps.map((step) => ({
    id: step.id,
    box: { x: step.x, y: step.y, width: CARD_WIDTH, height: heights.get(step.id) ?? CARD_HEIGHT },
  }));
  const doneIds = new Set(
    editor.draft.steps.filter((step) => isDoneStep(step, statuses)).map((step) => step.id),
  );

  return { cards, doneIds, measure };
}

// Brings a card into sight: a new step once it has a place, a card nudged by the keys.
function useShowCard(
  cards: () => CardBox[],
  show: (card: CardBox) => void,
  addedId: string | null,
) {
  const showCard = (stepId: string) => {
    const card = cards().find((candidate) => candidate.id === stepId);
    if (card) show(card);
  };

  const latest = useLatest(showCard);
  useEffect(() => {
    if (addedId) latest.current(addedId);
  }, [addedId, latest]);

  return showCard;
}

export function WorkflowCanvas({ editor, statuses }: WorkflowCanvasProps) {
  const { draft, problem } = editor;
  const viewportRef = useRef<HTMLDivElement>(null);
  const { cards, doneIds, measure } = useCards(editor, statuses);
  const latest = useLatest(cards);
  const view = useCanvasView(viewportRef, () => latest.current.map((card) => card.box));
  const placeAt = (at: Point) => {
    const viewport = viewportRef.current;
    const size = { width: viewport?.clientWidth || 900, height: viewport?.clientHeight || 560 };

    return panelPlace(toViewport(view.current(), at), ARROW_EDITOR_SIZE, size);
  };

  const actions = useCanvasActions(editor, statuses, placeAt);
  const boxOf = (stepId: string) => cards.find((card) => card.id === stepId)?.box;
  const connect = useConnect({
    view,
    targets: (fromId) =>
      latest.current.filter((card) => card.id !== fromId && !doneIds.has(card.id)),
    onConnect: actions.connect,
  });
  const showCard = useShowCard(
    () => latest.current,
    (card) => view.show(card.box),
    actions.addedId,
  );
  const model = actions.editorModel();

  return (
    <div className={styles.canvas}>
      <CanvasToolbar statuses={statuses} view={view} onAddStep={actions.addStep} />
      <div
        ref={viewportRef}
        role="group"
        aria-label="Workflow canvas"
        className={styles.viewport}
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
            zoom={() => view.zoom.get()}
            onMoved={showCard}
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
