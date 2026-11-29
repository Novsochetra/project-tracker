import { act, screen, waitFor } from '@testing-library/react';
import type { TicketListItem } from '@tracker/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listItem, makeBoard, STATUS } from '../../src/api/test/fixtures';
import { resetListView } from '../../src/features/project/listViewStore';
import {
  endOf,
  mockListLayout,
  nextFrame,
  pointer,
  press,
  rowButton,
  rowOf,
} from '../../src/features/project/test/listLayout';
import { renderProject } from '../../src/features/project/test/renderProject';
import { mockPhone, skipAnimations } from '../../src/overlays/testing';

vi.mock('../../src/features/projects/ProjectOptionsButton', () => ({
  ProjectOptionsButton: () => null,
}));

const many = (from: number, statusId: string, count: number): TicketListItem[] =>
  Array.from({ length: count }, (_, index) => listItem(from + index, statusId, index * 1000));

const settleTime = () => act(() => new Promise((resolve) => setTimeout(resolve, 400)));

interface PaddingWrite {
  value: string;
  still: boolean;
}

// What the group end's padding is set to, and whether it was told not to animate then.
function recordPadding(end: HTMLElement): PaddingWrite[] {
  const writes: PaddingWrite[] = [];
  const style = end.style;
  Object.defineProperty(style, 'paddingTop', {
    configurable: true,
    get: () => style.getPropertyValue('padding-top'),
    set: (value: string) => {
      writes.push({ value, still: end.hasAttribute('data-still') });
      style.setProperty('padding-top', value);
    },
  });

  return writes;
}

// Each look a row's style took, oldest first, and the attributes it gained or lost, from the
// records of its changes, so a check doesn't race the settle's end.
function watchRow(rowId: string) {
  const seen: MutationRecord[] = [];
  const observer = new MutationObserver((records) => seen.push(...records));
  observer.observe(document.body, {
    subtree: true,
    attributes: true,
    attributeOldValue: true,
    attributeFilter: ['style', 'data-leaving', 'data-arriving'],
  });

  return () => {
    const records = [...seen, ...observer.takeRecords()].filter(
      (record) => (record.target as Element).getAttribute('data-drop-row') === rowId,
    );
    observer.disconnect();
    const styles = records.filter((record) => record.attributeName === 'style');
    const last = styles.at(-1)?.target as Element | undefined;

    return {
      styles: [...styles.slice(1).map((record) => record.oldValue), last?.getAttribute('style')],
      attributes: records.flatMap((record) =>
        record.attributeName === 'style' ? [] : [record.attributeName],
      ),
    };
  };
}

const indexOf = (values: ReadonlyArray<string | null | undefined>, pattern: RegExp): number =>
  values.findIndex((value) => pattern.test(value ?? ''));

let restore: Array<() => void> = [];

beforeEach(() => {
  restore = [skipAnimations(), mockPhone(false), mockListLayout()];
});

afterEach(() => {
  restore.forEach((undo) => undo());
  resetListView('MOB');
  document.documentElement.removeAttribute('data-ticket-drag');
});

async function renderCollapsedDone() {
  const tickets = [listItem(1, STATUS.todo, 0), listItem(2, STATUS.todo, 1000)];
  const moveTicket = vi.fn(() => new Promise(() => undefined));
  renderProject({
    board: makeBoard([...tickets, ...many(11, STATUS.done, 7)]),
    client: { moveTicket },
  });
  await screen.findByRole('button', { name: /Show 2 more/ });

  return moveTicket;
}

// Dragging shows Done at 608 under three empty groups, its rows MOB-11 to MOB-15 from 649 down,
// 44px each, then Show more. MOB-1 folding away from To do moves Done up 44px.
async function dragIntoDone(firstY: number, y: number) {
  press(rowButton('MOB-1'), 160);
  pointer('pointermove', 170);
  pointer('pointermove', firstY);
  await nextFrame();
  pointer('pointermove', y);
  await nextFrame();
  pointer('pointerup', y);
}

// Dropping into a collapsed group pushed its last shown row behind Show more as the move showed:
// the row vanished and Show more snapped up the slot the group had grown by.
describe('regression: a drop into a collapsed group settles smoothly', () => {
  it('folds away the row the drop pushes behind Show more', async () => {
    const moveTicket = await renderCollapsedDone();
    const history = watchRow('t-15');

    // Between MOB-12 and MOB-13.
    await dragIntoDone(700, 701);
    await waitFor(() =>
      expect(moveTicket).toHaveBeenCalledWith('MOB-1', {
        statusId: STATUS.done,
        beforeId: 't-13',
        afterId: 't-12',
      }),
    );
    await screen.findByRole('button', { name: /Show 3 more/ });

    expect(endOf(STATUS.done)?.style.paddingTop).toBe('');

    await settleTime();
    expect(rowOf('t-15')).toBeNull();
    const { styles, attributes } = history();
    expect(attributes).toContain('data-leaving');
    const full = indexOf(styles, /height: 44px/);
    expect(full).toBeGreaterThanOrEqual(0);
    expect(indexOf(styles, /height: 0px; opacity: 0/)).toBeGreaterThan(full);
  });

  it('glides Show more up when the ticket goes behind it', async () => {
    const moveTicket = await renderCollapsedDone();
    const writes = recordPadding(endOf(STATUS.done)!);

    // After MOB-15, the last row shown.
    await dragIntoDone(840, 841);
    await waitFor(() =>
      expect(moveTicket).toHaveBeenCalledWith('MOB-1', {
        statusId: STATUS.done,
        beforeId: null,
        afterId: 't-15',
      }),
    );
    await screen.findByRole('button', { name: /Show 3 more/ });

    expect(writes.at(-1)).toEqual({ value: '', still: false });
    expect(writes.at(-2)).toEqual({ value: '44px', still: true });
  });

  it('unfolds the row a collapsed group shows again once the ticket left it', async () => {
    const tickets = [...many(1, STATUS.todo, 8), listItem(11, STATUS.done, 0)];
    renderProject({
      board: makeBoard(tickets),
      client: { moveTicket: vi.fn(() => new Promise(() => undefined)) },
    });
    await screen.findByRole('button', { name: /Show 3 more/ });
    const history = watchRow('t-6');

    // To do shows MOB-1 to MOB-5 at 141–361 and Show more; Done's MOB-11 sits at 821–865 while
    // dragging.
    press(rowButton('MOB-1'), 160);
    pointer('pointermove', 170);
    pointer('pointermove', 850);
    await nextFrame();
    pointer('pointerup', 850);
    await screen.findByRole('button', { name: /Show 2 more/ });

    await settleTime();
    const shown = rowOf('t-6');
    expect(shown).not.toHaveAttribute('data-arriving');
    expect(shown?.style.height).toBe('');
    const { styles, attributes } = history();
    expect(attributes).toEqual(['data-arriving', 'data-arriving']);
    const folded = indexOf(styles, /height: 0px; opacity: 0/);
    expect(folded).toBeGreaterThanOrEqual(0);
    expect(indexOf(styles, /^height: 44px;$/)).toBeGreaterThan(folded);
  });
});
