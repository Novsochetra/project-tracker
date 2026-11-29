import type { Activity } from '@tracker/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../../src/db/schema';
import { claimPendingUpload, type Uploader } from '../../src/repositories/attachments';
import { attachUploads } from '../../src/services/attachmentLinks';
import { lostClaimMessage } from '../../src/services/linkRefusal';
import { fileUpload } from '../helpers/fixtures';
import { DIALECTS, useTestServer } from '../helpers/server';

const PERSON: Uploader = { userId: null, tokenId: null };

// Runs `first` just before the query a builder chain ends in is sent.
function runningFirst<T extends object>(builder: T, first: () => Promise<unknown>): T {
  return new Proxy(builder, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property, target);
      if (typeof value !== 'function') return value;

      return (...args: unknown[]) => {
        if (property === 'executeTakeFirst') {
          return first().then(() => Reflect.apply(value, target, args) as unknown);
        }

        const next: unknown = Reflect.apply(value, target, args);

        return typeof next === 'object' && next !== null ? runningFirst(next, first) : next;
      };
    },
  });
}

// SQLite and PGlite run one transaction at a time, so two requests can't meet between the check
// and the claim. This plays the other request's claim just before the claim of the `nth` file.
function claimedMeanwhile(trx: Db, nth: number, steal: () => Promise<unknown>): Db {
  let updates = 0;

  return new Proxy(trx, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property, target);
      if (typeof value !== 'function') return value;

      return (...args: unknown[]) => {
        const builder: unknown = Reflect.apply(value, target, args);
        if (property !== 'updateTable') return builder;

        updates += 1;

        return updates === nth ? runningFirst(builder as object, steal) : builder;
      };
    },
  });
}

// The claim is the one write that decides who gets a pending upload, so its condition must hold
// even when the check before it read the file as pending (PT-279).
describe.each(DIALECTS)('claiming a pending upload (%s)', (dialect) => {
  const api = useTestServer(dialect);
  let ticketId = '';
  let comments: Activity[] = [];

  const upload = async () => (await api.upload(fileUpload())).body.id;
  const placeOf = (id: string) =>
    api.db
      .selectFrom('attachments')
      .select(['ticketId', 'activityId', 'position'])
      .where('id', '=', id)
      .executeTakeFirstOrThrow();
  const onComment = (index: number) => ({
    ticketId,
    activityId: comments[index]?.id ?? '',
    position: 0,
  });

  beforeEach(async () => {
    const person = api.client();
    await person.createProject({ name: 'Mobile', key: 'MOB' });
    ticketId = (await person.createTicket('MOB', { title: 'Crash' })).id;
    comments = [
      await person.addComment('MOB-1', { text: 'One' }),
      await person.addComment('MOB-1', { text: 'Two' }),
    ];
  });

  it('gives the upload to the first claim only', async () => {
    const file = await upload();

    expect(await claimPendingUpload(api.db, file, onComment(0), PERSON)).toBe(true);
    expect(await claimPendingUpload(api.db, file, onComment(1), PERSON)).toBe(false);
    expect(await placeOf(file)).toEqual(onComment(0));
  });

  it('leaves a file on the ticket where it is', async () => {
    const file = (await api.upload(fileUpload({ ticketKey: 'MOB-1' }))).body.id;

    expect(await claimPendingUpload(api.db, file, onComment(0), PERSON)).toBe(false);
    expect(await placeOf(file)).toEqual({ ticketId, activityId: null, position: 0 });
  });

  it('leaves another caller’s upload pending', async () => {
    const file = await upload();
    const callers: Uploader[] = [
      { userId: null, tokenId: 'token-a' },
      { userId: 'someone', tokenId: null },
    ];

    for (const uploader of callers) {
      expect(await claimPendingUpload(api.db, file, onComment(0), uploader)).toBe(false);
    }

    expect(await placeOf(file)).toEqual({ ticketId: null, activityId: null, position: 0 });
  });

  it('attaches nothing when another request claims a file between the check and the claim', async () => {
    const [first, second] = [await upload(), await upload()];
    const target = { ticketId, activityId: comments[0]?.id ?? '', uploader: PERSON };
    const steal = (trx: Db) => () =>
      trx.updateTable('attachments').set(onComment(1)).where('id', '=', second).execute();

    const attempt = api.db
      .transaction()
      .execute((trx) =>
        attachUploads(claimedMeanwhile(trx, 2, steal(trx)), [first, second], target),
      );

    await expect(attempt).rejects.toMatchObject({ message: lostClaimMessage(second) });
    expect(await placeOf(first)).toEqual({ ticketId: null, activityId: null, position: 0 });
  });
});
