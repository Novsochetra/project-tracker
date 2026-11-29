import { describe, expect, it } from 'vitest';
import { formatActivity } from '../../src/format/activity';
import {
  OLD_DESCRIPTION_MIN_CUT_CHARS,
  OLD_DESCRIPTIONS_BUDGET_CHARS,
  oldDescriptions,
} from '../../src/format/oldDescriptions';
import { activity, at } from '../fixtures';

const claude = { kind: 'agent', name: 'Claude' } as const;

const edit = (minute: number, oldText: string) =>
  activity({
    id: `edit${minute}`,
    actor: claude,
    text: `changed the description\n${oldText}`,
    createdAt: at(3, 9, minute),
  });

const lines = (count: number, width = 50): string =>
  Array.from({ length: count }, (_, index) => `${index}`.padEnd(width - 1, '.') + '\n').join('');

const statuses = (items: ReturnType<typeof edit>[]) =>
  [...oldDescriptions(items).values()].map((old) =>
    old.status === 'shown' ? [old.text.length, old.fullLength] : ['noted', old.fullLength],
  );

describe('old descriptions in get_ticket', () => {
  it('share 20,000 characters', () => {
    expect(OLD_DESCRIPTIONS_BUDGET_CHARS).toBe(20_000);
  });

  it('shows each one whole while they fit, oldest first in the activity', () => {
    expect(formatActivity([edit(0, 'First words.'), edit(1, 'Second words.')])).toBe(
      [
        '- Claude changed the description · 2026-10-03 09:00',
        'The old description:',
        '```',
        'First words.',
        '```',
        '- Claude changed the description · 2026-10-03 09:01',
        'The old description:',
        '```',
        'Second words.',
        '```',
      ].join('\n'),
    );
  });

  it('cuts the newest at a whole line, then only notes the older ones', () => {
    const text = formatActivity([edit(0, 'x'.repeat(12_345)), edit(1, lines(1_000))]);
    const shown = lines(400);
    expect(text).toBe(
      [
        '- Claude changed the description · 2026-10-03 09:00',
        'The old description (12,345 characters) is kept in the app, not shown here.',
        '- Claude changed the description · 2026-10-03 09:01',
        'The old description:',
        `\`\`\`\n${shown.slice(0, -1)}\n\`\`\``,
        '(Cut after 20,000 of 50,000 characters, 30,000 left out. The whole old description is in the app.)',
      ].join('\n'),
    );
  });

  it('gives an older one what the newer ones left, so a long text of the person still shows', () => {
    const items = [edit(0, 'oldest'), edit(1, lines(1_000)), edit(2, 'x'.repeat(5_000))];
    expect(statuses(items)).toEqual([
      [5_000, 5_000],
      [15_000, 50_000],
      ['noted', 6],
    ]);
  });

  it('notes the rest once the budget is used up exactly', () => {
    const items = [edit(0, 'oldest'), edit(1, 'x'.repeat(OLD_DESCRIPTIONS_BUDGET_CHARS))];
    expect(statuses(items)).toEqual([
      [20_000, 20_000],
      ['noted', 6],
    ]);
  });

  it('only notes one that does not fit when less than 1,000 characters are left', () => {
    expect(OLD_DESCRIPTION_MIN_CUT_CHARS).toBe(1_000);
    const newest = 'x'.repeat(OLD_DESCRIPTIONS_BUDGET_CHARS - 999);
    const items = [edit(0, 'oldest'), edit(1, 'y'.repeat(1_000)), edit(2, newest)];
    expect(statuses(items)).toEqual([
      [19_001, 19_001],
      ['noted', 1_000],
      ['noted', 6],
    ]);
  });

  it('still cuts one when exactly 1,000 characters are left, or shows a shorter one whole', () => {
    const newest = 'x'.repeat(OLD_DESCRIPTIONS_BUDGET_CHARS - 1_000);
    const items = [edit(0, 'z'.repeat(500)), edit(1, 'y'.repeat(5_000)), edit(2, newest)];
    expect(statuses(items)).toEqual([
      [19_000, 19_000],
      [1_000, 5_000],
      ['noted', 500],
    ]);
    const small = [edit(0, 'tail'), edit(1, 'x'.repeat(OLD_DESCRIPTIONS_BUDGET_CHARS - 10))];
    expect(statuses(small)).toEqual([
      [19_990, 19_990],
      [4, 4],
    ]);
  });

  it('fences what it shows by the backticks in the shown part', () => {
    const oldText = `Run \`npm test\`.\n${lines(500)}\`\`\`\`\`\nlate\n`;
    const text = formatActivity([edit(0, oldText)]);
    expect(text).toContain('The old description:\n```\nRun `npm test`.\n');
    expect(text).not.toContain('`````');
  });

  it('counts only events, not a comment that reads like one', () => {
    const comment = activity({ type: 'comment', text: 'changed the description\nmy notes' });
    expect(oldDescriptions([comment, edit(0, 'kept')]).size).toBe(1);
  });
});
