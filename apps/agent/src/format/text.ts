import type { Actor } from '@tracker/shared';

export const SEP = ' · ';

export { formatBytes } from '@tracker/shared';

const NUMBER = new Intl.NumberFormat('en-US');

export const formatCount = (count: number): string => NUMBER.format(count);

const pad = (value: number): string => String(value).padStart(2, '0');

export function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

  return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Agents read this output, so the person is "User" rather than the web app's "You".
export function authorName(actor: Actor): string {
  const name = actor.name.trim();
  if (name) return name;

  return actor.kind === 'agent' ? 'Agent' : 'User';
}

// A title is one line wherever an agent reads it, so a line break in it can't start a heading of
// its own, such as a Step block that isn't the tracker's.
export const titleText = (title: string): string => title.replace(/\s+/g, ' ').trim() || 'Untitled';

const longestBacktickRun = (text: string): number =>
  (text.match(/`+/g) ?? []).reduce((longest, run) => Math.max(longest, run.length), 0);

// A fence longer than any run of backticks inside, so the contents can't close it early.
export function fenced(text: string): string {
  const fence = '`'.repeat(Math.max(3, longestBacktickRun(text) + 1));

  return `${fence}\n${text.replace(/\r?\n$/, '')}\n${fence}`;
}

const ENDS_IN_HIGH_SURROGATE = /[\uD800-\uDBFF]$/;

// Ending on a whole line keeps a cut log readable; without a line break in the second half,
// the cut stays put but never between the two halves of an emoji.
export function cutText(text: string, max: number): string {
  if (text.length <= max) return text;

  const part = text.slice(0, max);
  const lineEnd = part.lastIndexOf('\n');
  if (lineEnd >= max / 2) return part.slice(0, lineEnd + 1);

  return ENDS_IN_HIGH_SURROGATE.test(part) ? part.slice(0, -1) : part;
}
