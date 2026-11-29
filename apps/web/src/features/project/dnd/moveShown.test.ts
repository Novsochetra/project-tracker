import { describe, expect, it } from 'vitest';
import { showsMove } from './moveShown';

const ticket = (id: string, statusId: string, rank: number) => ({ id, num: 1, statusId, rank });

const TICKETS = [
  ticket('a', 'todo', 0),
  ticket('b', 'todo', 1000),
  ticket('c', 'done', 0),
  ticket('d', 'done', 1000),
];

describe('showsMove', () => {
  it('waits while the ticket is still in its old group', () => {
    expect(showsMove(TICKETS, 'a', { statusId: 'done', beforeId: 'd', afterId: 'c' })).toBe(false);
  });

  it('sees the ticket before the row it was dropped before', () => {
    const moved = [...TICKETS.slice(1), ticket('a', 'done', 500)];

    expect(showsMove(moved, 'a', { statusId: 'done', beforeId: 'd', afterId: 'c' })).toBe(true);
    expect(showsMove(moved, 'a', { statusId: 'done', beforeId: 'c', afterId: null })).toBe(false);
  });

  it('sees the ticket after the row it was dropped after, at a group end', () => {
    const moved = [...TICKETS.slice(1), ticket('a', 'done', 2000)];

    expect(showsMove(moved, 'a', { statusId: 'done', beforeId: null, afterId: 'd' })).toBe(true);
    expect(showsMove(moved, 'a', { statusId: 'done', beforeId: null, afterId: 'c' })).toBe(false);
  });

  it('sees the ticket last in a group it was dropped into empty', () => {
    expect(showsMove(TICKETS, 'b', { statusId: 'todo' })).toBe(true);
    expect(showsMove(TICKETS, 'a', { statusId: 'todo' })).toBe(false);
  });
});
