import type { WorkflowDraftArrow } from '@tracker/shared';
import { describe, expect, it } from 'vitest';
import { CARD_HEIGHT, CARD_WIDTH, selfRoute, type Box } from './geometry';
import { arrowSlots, routeArrows } from './routes';

const arrow = (id: string, fromStepId: string, toStepId: string): WorkflowDraftArrow => ({
  id,
  fromStepId,
  toStepId,
  action: 'submit',
  condition: '',
});

const boxes: Record<string, Box> = {
  a: { x: 0, y: 0, width: CARD_WIDTH, height: CARD_HEIGHT },
  b: { x: 320, y: 0, width: CARD_WIDTH, height: CARD_HEIGHT },
  c: { x: 640, y: 0, width: CARD_WIDTH, height: CARD_HEIGHT },
};

const boxOf = (id: string): Box | undefined => boxes[id];

describe('arrowSlots', () => {
  it('numbers the arrows between the same two steps', () => {
    const slots = arrowSlots([arrow('1', 'a', 'b'), arrow('2', 'a', 'b'), arrow('3', 'b', 'a')]);
    expect(slots.get('1')).toEqual({ index: 0, count: 2 });
    expect(slots.get('2')).toEqual({ index: 1, count: 2 });
    expect(slots.get('3')).toEqual({ index: 0, count: 1 });
  });
});

describe('routeArrows', () => {
  it('leaves out an arrow whose step is gone', () => {
    const routed = routeArrows([arrow('1', 'a', 'b'), arrow('2', 'a', 'gone')], boxOf);
    expect(routed.map(({ arrow: routedArrow }) => routedArrow.id)).toEqual(['1']);
  });

  it('puts overlapping loops in separate lanes, the shorter one nearest the cards', () => {
    const routed = routeArrows([arrow('long', 'c', 'a'), arrow('short', 'b', 'a')], boxOf);
    const floorOf = (id: string) =>
      routed.find(({ arrow: routedArrow }) => routedArrow.id === id)!.route.label.y;
    expect(floorOf('short')).toBeLessThan(floorOf('long'));
  });

  it('draws an arrow back to its own step as a loop over its card, one above another', () => {
    const routed = routeArrows([arrow('stay', 'b', 'b'), arrow('again', 'b', 'b')], boxOf);
    expect(routed[0]!.route).toEqual(selfRoute(boxes.b!, 0));
    expect(routed[1]!.route).toEqual(selfRoute(boxes.b!, 1));
  });

  it('keeps loops that do not overlap on the same lane', () => {
    const wide: Record<string, Box> = {
      ...boxes,
      d: { x: 960, y: 0, width: CARD_WIDTH, height: CARD_HEIGHT },
    };
    const routed = routeArrows(
      [arrow('left', 'b', 'a'), arrow('right', 'd', 'c')],
      (id) => wide[id],
    );
    expect(routed[0]!.route.label.y).toBe(routed[1]!.route.label.y);
  });
});
