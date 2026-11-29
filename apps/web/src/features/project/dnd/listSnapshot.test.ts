import { describe, expect, it } from 'vitest';
import { listItem, STATUS, statuses } from '../../../api/test/fixtures';
import { listChanged, type ListWatch } from './listSnapshot';

const tickets = [listItem(1, STATUS.todo, 0)];
const watch: ListWatch = { tickets, statuses, zones: true, active: true };

describe('listChanged', () => {
  it('sees a new list while a drag is on or settling', () => {
    expect(listChanged(watch, { ...watch, tickets: [...tickets] })).toBe(true);
    expect(listChanged(watch, { ...watch, statuses: [...statuses] })).toBe(true);
    expect(listChanged(watch, { ...watch, active: false, tickets: [...tickets] })).toBe(true);
  });

  it('sees the drop zones go, not come', () => {
    expect(listChanged(watch, { ...watch, zones: false })).toBe(true);
    expect(listChanged({ ...watch, zones: false }, watch)).toBe(false);
  });

  it('leaves the list alone otherwise', () => {
    expect(listChanged(watch, { ...watch })).toBe(false);
    const idle = { ...watch, active: false };
    expect(listChanged(idle, { ...idle, tickets: [...tickets] })).toBe(false);
  });
});
