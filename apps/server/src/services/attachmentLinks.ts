import type { Db } from '../db/schema';
import { invalidInput } from '../errors';
import {
  claimPendingUpload,
  listReachableAttachments,
  listTicketAttachments,
  nextTicketPosition,
  reachableAttachmentIds,
  type Uploader,
} from '../repositories/attachments';
import type { UserContext } from './context';
import { linkRefusal, lostClaimMessage } from './linkRefusal';

// The uploader is whose pending uploads may be attached.
export interface LinkTarget {
  ticketId: string;
  activityId: string | null;
  uploader: Uploader;
}

export const uploaderOf = (ctx: UserContext): Uploader => ({
  userId: ctx.scope,
  tokenId: ctx.tokenId,
});

// Every id is checked before any file moves, and the caller's transaction rolls back a claim
// lost to another request, so a refused create attaches nothing. Files upload side by side and
// arrive in any order, so their place comes from `ids`, the order they were picked in.
export async function attachUploads(
  db: Db,
  ids: readonly string[],
  target: LinkTarget,
  firstPosition = 0,
): Promise<void> {
  const unique = [...new Set(ids)];
  const { ticketId, activityId, uploader } = target;
  const files = await listReachableAttachments(db, unique, uploader.userId);
  const refusal = linkRefusal(unique, files, uploader.tokenId);
  if (refusal) throw refusal;

  for (const [index, id] of unique.entries()) {
    const place = { ticketId, activityId, position: firstPosition + index };
    if (!(await claimPendingUpload(db, id, place, uploader))) {
      throw invalidInput(lostClaimMessage(id));
    }
  }
}

export interface LaterUploads {
  attached: boolean;
  // Named files that are gone, in the order named.
  leftOut: string[];
}

// A repeated create may name files chosen after the first one, when its answer was lost; they go
// after the ticket's other files, as a file uploaded to it later would. It also names the files the
// first one attached, and one removed from the ticket since is gone, as is a later upload that
// expired: a file that is gone is left out instead of refusing the rest, and the answer says so.
// One that can't be attached otherwise (on another ticket or a comment, or another caller's
// pending upload) refuses the repeat, as it would a create.
export async function attachLaterUploads(
  db: Db,
  { ticketId, uploader }: Pick<LinkTarget, 'ticketId' | 'uploader'>,
  ids: readonly string[],
): Promise<LaterUploads> {
  const own = await listTicketAttachments(db, ticketId);
  const attached = new Set(own.filter((row) => row.activityId === null).map((row) => row.id));
  const named = [...new Set(ids)];
  const existing = await reachableAttachmentIds(db, named, uploader.userId);
  const leftOut = named.filter((id) => !existing.has(id));
  const later = named.filter((id) => existing.has(id) && !attached.has(id));
  if (later.length === 0) return { attached: false, leftOut };
  const target = { ticketId, activityId: null, uploader };
  await attachUploads(db, later, target, await nextTicketPosition(db, ticketId));

  return { attached: true, leftOut };
}
