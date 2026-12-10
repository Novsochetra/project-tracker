import type { Label } from '@tracker/shared';
import { describe, expect, it } from 'vitest';
import { reorderLabelList } from './labels';

const label = (id: string, position: number): Label => ({
  id,
  projectId: 'p1',
  name: id,
  color: '#B42318',
  template: '',
  instructions: '',
  position,
  createdAt: 1,
  createdByAgent: '',
});

describe('reorderLabelList', () => {
  it('follows the dragged order', () => {
    const labels = [label('bug', 0), label('idea', 1)];

    expect(reorderLabelList(labels, ['idea', 'bug']).map((item) => item.id)).toEqual([
      'idea',
      'bug',
    ]);
  });

  it('puts a label missing from the order after it, even one made at the top', () => {
    const labels = [label('fresh', -1), label('bug', 0), label('idea', 1)];

    expect(reorderLabelList(labels, ['idea', 'bug']).map((item) => item.id)).toEqual([
      'idea',
      'bug',
      'fresh',
    ]);
  });
});
