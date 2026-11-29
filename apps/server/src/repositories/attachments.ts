import type { ExpressionBuilder } from 'kysely';
import type { UserScope } from '../auth/scope';
import type { AttachmentRow, Database, Db } from '../db/schema';

// A Postgres integer stops at 2^31 - 1 where SQLite's goes on, and a corrupt image can claim up to
// 2^32 - 1 pixels (a 500 on Postgres only). No real image is that large, so it counts as unknown.
const INTEGER_MAX = 2_147_483_647;

export const storableDimension = (value: number | null): number | null =>
  value !== null && value <= INTEGER_MAX ? value : null;

export async function insertAttachment(db: Db, row: AttachmentRow): Promise<void> {
  const width = storableDimension(row.width);
  const height = storableDimension(row.height);
  await db
    .insertInto('attachments')
    .values({ ...row, width, height })
    .execute();
}

export type FinishedUpload = Pick<AttachmentRow, 'size' | 'ticketId' | 'position'>;

export async function finishAttachmentRow(
  db: Db,
  id: string,
  done: FinishedUpload,
): Promise<boolean> {
  const result = await db
    .updateTable('attachments')
    .set(done)
    .where('id', '=', id)
    .executeTakeFirst();

  return Number(result.numUpdatedRows) > 0;
}

export const findAttachmentById = (db: Db, id: string) =>
  db.selectFrom('attachments').selectAll().where('id', '=', id).executeTakeFirst();

export const listTicketAttachments = (db: Db, ticketId: string) =>
  db
    .selectFrom('attachments')
    .selectAll()
    .where('ticketId', '=', ticketId)
    .orderBy('position')
    .orderBy('createdAt')
    .orderBy('id')
    .execute();

export const listActivityAttachments = (db: Db, activityId: string) =>
  db
    .selectFrom('attachments')
    .selectAll()
    .where('activityId', '=', activityId)
    .orderBy('position')
    .orderBy('createdAt')
    .orderBy('id')
    .execute();

// Whoever uploads a file: the user it is for, and the API token it came with (null for the
// person's session).
export interface Uploader {
  userId: UserScope;
  tokenId: string | null;
}

type AttachmentColumn = 'userId' | 'uploadedByTokenId';

const isValue =
  (column: AttachmentColumn, value: string | null) =>
  (eb: ExpressionBuilder<Database, 'attachments'>) =>
    value === null ? eb(column, 'is', null) : eb(column, '=', value);

const pendingOf = (uploader: Uploader) => (eb: ExpressionBuilder<Database, 'attachments'>) =>
  eb.and([
    eb('ticketId', 'is', null),
    eb('activityId', 'is', null),
    isValue('userId', uploader.userId)(eb),
    isValue('uploadedByTokenId', uploader.tokenId)(eb),
  ]);

export type LinkableAttachment = Pick<
  AttachmentRow,
  'id' | 'ticketId' | 'activityId' | 'uploadedByTokenId'
>;

// Another user's file counts as missing, so the answer never tells that its id exists.
export async function listReachableAttachments(
  db: Db,
  ids: readonly string[],
  scope: UserScope,
): Promise<LinkableAttachment[]> {
  if (ids.length === 0) return [];

  return db
    .selectFrom('attachments')
    .leftJoin('tickets', 'tickets.id', 'attachments.ticketId')
    .leftJoin('projects', 'projects.id', 'tickets.projectId')
    .select([
      'attachments.id',
      'attachments.ticketId',
      'attachments.activityId',
      'attachments.uploadedByTokenId',
    ])
    .where('attachments.id', 'in', [...ids])
    .where((eb) => {
      const mine = (column: 'attachments.userId' | 'projects.ownerId') =>
        scope === null ? eb(column, 'is', null) : eb(column, '=', scope);

      return eb.or([
        eb.and([eb('attachments.ticketId', 'is', null), mine('attachments.userId')]),
        eb.and([eb('attachments.ticketId', 'is not', null), mine('projects.ownerId')]),
      ]);
    })
    .execute();
}

export async function reachableAttachmentIds(
  db: Db,
  ids: readonly string[],
  scope: UserScope,
): Promise<Set<string>> {
  const rows = await listReachableAttachments(db, ids, scope);

  return new Set(rows.map((row) => row.id));
}

export type AttachmentPlace = Pick<AttachmentRow, 'ticketId' | 'activityId' | 'position'>;

// The condition is in the UPDATE itself, so of two requests that claim one upload at once only
// one changes the row: on Postgres the second waits for the first's row lock, then finds the file
// no longer pending.
export async function claimPendingUpload(
  db: Db,
  id: string,
  place: AttachmentPlace,
  uploader: Uploader,
): Promise<boolean> {
  const result = await db
    .updateTable('attachments')
    .set(place)
    .where('id', '=', id)
    .where(pendingOf(uploader))
    .executeTakeFirst();

  return Number(result.numUpdatedRows) === 1;
}

export async function nextTicketPosition(db: Db, ticketId: string): Promise<number> {
  const row = await db
    .selectFrom('attachments')
    .select((eb) => eb.fn.max('position').as('last'))
    .where('ticketId', '=', ticketId)
    .where('activityId', 'is', null)
    .executeTakeFirst();

  return row?.last === null || row?.last === undefined ? 0 : Number(row.last) + 1;
}

export async function deleteAttachmentRows(db: Db, ids: readonly string[]): Promise<void> {
  if (ids.length > 0)
    await db
      .deleteFrom('attachments')
      .where('id', 'in', [...ids])
      .execute();
}

const storageKeys = (rows: { storageKey: string }[]) => rows.map((row) => row.storageKey);

export const storageKeysOfTicket = async (db: Db, ticketId: string) =>
  storageKeys(
    await db
      .selectFrom('attachments')
      .select('storageKey')
      .where('ticketId', '=', ticketId)
      .execute(),
  );

export const storageKeysOfActivity = async (db: Db, activityId: string) =>
  storageKeys(
    await db
      .selectFrom('attachments')
      .select('storageKey')
      .where('activityId', '=', activityId)
      .execute(),
  );

export const storageKeysOfProject = async (db: Db, projectId: string) =>
  storageKeys(
    await db
      .selectFrom('attachments')
      .innerJoin('tickets', 'tickets.id', 'attachments.ticketId')
      .select('attachments.storageKey')
      .where('tickets.projectId', '=', projectId)
      .execute(),
  );

export const listPendingBefore = (db: Db, before: number) =>
  db
    .selectFrom('attachments')
    .select(['id', 'storageKey'])
    .where('ticketId', 'is', null)
    .where('activityId', 'is', null)
    .where('createdAt', '<', before)
    .execute();

export const assignOwnerlessUploads = (db: Db, userId: string) =>
  db.updateTable('attachments').set({ userId }).where('userId', 'is', null).execute();

export const allStorageKeys = async (db: Db) =>
  storageKeys(await db.selectFrom('attachments').select('storageKey').execute());
