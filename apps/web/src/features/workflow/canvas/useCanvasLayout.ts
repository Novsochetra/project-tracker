import type { Status } from '@tracker/shared';
import { useRef } from 'react';
import { useLatest } from '../../../lib/useLatest';
import { isDoneStep } from '../draftModel';
import type { WorkflowEditor } from '../useWorkflowEditor';
import { CARD_HEIGHT, CARD_WIDTH, type Box, type Point } from './geometry';
import { routeArrows } from './routes';
import { useCanvasFocus } from './useCanvasFocus';
import { useCanvasView } from './useCanvasView';
import { useCardHeights } from './useCardHeights';
import type { CardBox } from './useConnect';
import { ARROW_EDITOR_SIZE, panelPlace, toViewport } from './view';

// What a chip takes around its spot, to pan a focused chip into view.
const CHIP_BOX = { width: 160, height: 32 };

function useCards(editor: WorkflowEditor, statuses: readonly Status[]) {
  const { heights, measure } = useCardHeights();
  const cards: CardBox[] = editor.draft.steps.map((step) => ({
    id: step.id,
    box: { x: step.x, y: step.y, width: CARD_WIDTH, height: heights.get(step.id) ?? CARD_HEIGHT },
  }));
  const doneIds = new Set(
    editor.draft.steps.filter((step) => isDoneStep(step, statuses)).map((step) => step.id),
  );
  const boxOf = (stepId: string) => cards.find((card) => card.id === stepId)?.box;
  const routes = () => routeArrows(editor.draft.arrows, boxOf);

  return { cards, doneIds, measure, boxOf, routes };
}

// Where the cards and arrows are, the pan and zoom over them, and focus that pans to what it
// lands on.
export function useCanvasLayout(editor: WorkflowEditor, statuses: readonly Status[]) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const layout = useCards(editor, statuses);
  const latest = useLatest(layout);
  // Fit frames the arrows and their chips as well as the cards: a loop runs out past them.
  const view = useCanvasView(viewportRef, () => [
    ...latest.current.cards.map((card) => card.box),
    ...latest.current.routes().map(({ route }) => route.extent),
  ]);
  const boxOfChip = (arrowId: string): Box | undefined => {
    const label = latest.current.routes().find(({ arrow }) => arrow.id === arrowId)?.route.label;
    if (!label) return undefined;

    return { x: label.x - CHIP_BOX.width / 2, y: label.y - CHIP_BOX.height / 2, ...CHIP_BOX };
  };

  const showStep = (stepId: string) => {
    const box = latest.current.boxOf(stepId);
    if (box) view.show(box);
  };

  const focus = useCanvasFocus({
    viewportRef,
    boxOfStep: (stepId) => latest.current.boxOf(stepId),
    boxOfChip,
    show: view.show,
  });
  const placeAt = (at: Point) => {
    const viewport = viewportRef.current;
    const size = { width: viewport?.clientWidth || 900, height: viewport?.clientHeight || 560 };

    return panelPlace(toViewport(view.current(), at), ARROW_EDITOR_SIZE, size);
  };

  return {
    ...layout,
    viewportRef,
    view,
    focus,
    placeAt,
    showStep,
    // An arrow may end on its own card (it stays put), never on a Done one.
    targets: () => latest.current.cards.filter((card) => !latest.current.doneIds.has(card.id)),
  };
}
