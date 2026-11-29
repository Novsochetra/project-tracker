import { describe, expect, it } from 'vitest';
import { authorName, cutText, formatBytes, formatTime } from '../../src/format/text';
import { at } from '../fixtures';

describe('formatBytes', () => {
  it('uses B, KB and MB', () => {
    expect(formatBytes(800)).toBe('800 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(348_160)).toBe('340 KB');
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 MB');
    expect(formatBytes(1_258_291)).toBe('1.2 MB');
  });
});

describe('cutText', () => {
  it('leaves a text that fits as it is', () => {
    expect(cutText('short\n', 6)).toBe('short\n');
  });

  it('ends on the last whole line when it is in the second half', () => {
    expect(cutText('aaaa\nbbbbbbbb', 8)).toBe('aaaa\n');
    expect(cutText('a\nbbbbbbbbbb', 8)).toBe('a\nbbbbbb');
  });

  it('keeps a CRLF line end whole', () => {
    expect(cutText('xxxxxxxx\r\nxxxxxxxx\r\nxxxxxxxx\r\n', 25)).toBe('xxxxxxxx\r\nxxxxxxxx\r\n');
  });

  it('never splits the two halves of an emoji', () => {
    expect(cutText(`${'a'.repeat(9)}📄b`, 10)).toBe('a'.repeat(9));
    expect(cutText(`${'a'.repeat(9)}📄b`, 11)).toBe(`${'a'.repeat(9)}📄`);
  });
});

describe('formatTime', () => {
  it('prints local date and time as YYYY-MM-DD HH:MM', () => {
    expect(formatTime(at(2, 14, 5))).toBe('2026-10-02 14:05');
    expect(formatTime(at(9, 9))).toBe('2026-10-09 09:00');
  });
});

describe('authorName', () => {
  it('calls the nameless person "User" so agents do not read it as themselves', () => {
    expect(authorName({ kind: 'human', name: '' })).toBe('User');
  });

  it('uses the actor name when there is one', () => {
    expect(authorName({ kind: 'agent', name: ' Claude ' })).toBe('Claude');
    expect(authorName({ kind: 'human', name: 'Sam' })).toBe('Sam');
  });

  it('falls back to "Agent" for a nameless agent', () => {
    expect(authorName({ kind: 'agent', name: '' })).toBe('Agent');
  });
});
