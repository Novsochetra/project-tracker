import { describe, expect, it } from 'vitest';
import type { LinkableAttachment } from '../../src/repositories/attachments';
import {
  attachedFileMessage,
  linkRefusal,
  missingFileMessage,
  othersFileMessage,
} from '../../src/services/linkRefusal';

const pending = (id: string, uploadedByTokenId: string | null = null): LinkableAttachment => ({
  id,
  ticketId: null,
  activityId: null,
  uploadedByTokenId,
});

const refusal = (...args: Parameters<typeof linkRefusal>) => {
  const error = linkRefusal(...args);

  return error && { code: error.code, message: error.message };
};

describe('linkRefusal', () => {
  it('takes the caller’s own pending uploads, and no ids at all', () => {
    expect(linkRefusal(['p1', 'p2'], [pending('p1'), pending('p2')], null)).toBeNull();
    expect(linkRefusal(['t1'], [pending('t1', 'token-a')], 'token-a')).toBeNull();
    expect(linkRefusal([], [], 'token-a')).toBeNull();
  });

  it('refuses an id it was not given as missing', () => {
    expect(refusal(['p1', 'gone'], [pending('p1')], null)).toEqual({
      code: 'invalid_input',
      message: missingFileMessage('gone'),
    });
  });

  it('refuses a file on a ticket or on a comment', () => {
    const onTicket = { ...pending('f1'), ticketId: 'ticket' };
    const onComment = { ...pending('f2'), ticketId: 'ticket', activityId: 'comment' };

    for (const file of [onTicket, onComment]) {
      expect(refusal([file.id], [file], null)).toEqual({
        code: 'invalid_input',
        message: attachedFileMessage(file.id),
      });
    }
  });

  it('refuses another caller’s pending upload', () => {
    const cases: [LinkableAttachment, string | null][] = [
      [pending('person'), 'token-a'],
      [pending('agent', 'token-a'), null],
      [pending('agent', 'token-a'), 'token-b'],
    ];

    for (const [file, tokenId] of cases) {
      expect(refusal([file.id], [file], tokenId)).toEqual({
        code: 'forbidden',
        message: othersFileMessage(file.id),
      });
    }
  });

  it('names the first id refused, in the order given', () => {
    const files = [
      pending('mine'),
      pending('theirs', 'token-a'),
      { ...pending('on'), ticketId: 't' },
    ];

    expect(linkRefusal(['mine', 'on', 'theirs'], files, null)?.message).toBe(
      attachedFileMessage('on'),
    );
  });
});
