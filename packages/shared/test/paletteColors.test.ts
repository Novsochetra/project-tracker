import { describe, expect, it } from 'vitest';
import { STATUS_COLORS } from '../src/domain/status';
import { firstUnusedColor, newLabelColor, sameColor } from '../src/logic/paletteColors';

describe('palette colors', () => {
  it('compare in any case', () => {
    expect(sameColor('#8e8e99', '#8E8E99')).toBe(true);
    expect(sameColor('#8E8E99', '#C26A06')).toBe(false);
  });

  it('give the first color nothing has yet, and cycle once every color is used', () => {
    expect(firstUnusedColor([])).toBe(STATUS_COLORS[0]);
    expect(firstUnusedColor([{ color: '#8e8e99' }])).toBe(STATUS_COLORS[1]);
    const all = STATUS_COLORS.map((color) => ({ color }));
    expect(firstUnusedColor(all)).toBe(STATUS_COLORS[0]);
  });
});

describe('a new label’s color', () => {
  it('is never gray for a project’s first label', () => {
    expect(newLabelColor([])).toBe(STATUS_COLORS[1]);
  });

  it('is the first color no label has, gray counted as taken', () => {
    expect(newLabelColor([{ color: STATUS_COLORS[1] }, { color: STATUS_COLORS[2] }])).toBe(
      STATUS_COLORS[3],
    );
    expect(newLabelColor([{ color: STATUS_COLORS[0] }])).toBe(STATUS_COLORS[1]);
  });

  it('cycles past the palette once every color is used', () => {
    const all = STATUS_COLORS.slice(1).map((color) => ({ color }));
    expect(newLabelColor(all)).toBe(STATUS_COLORS[0]);
  });
});
