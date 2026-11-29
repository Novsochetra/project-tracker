import { forbidden, invalidInput, type AppError } from '../errors';
import type { LinkableAttachment } from '../repositories/attachments';

// The person reads these in the app too, so the id, which only an agent needs, goes last.
export const missingFileMessage = (id: string) =>
  `A file to attach was not found: upload it again (id ${id}).`;

export const attachedFileMessage = (id: string) =>
  'A file to attach is already on a ticket or a comment, and only a new upload can be attached: ' +
  `upload it again (id ${id}).`;

export const othersFileMessage = (id: string) =>
  'A file to attach was uploaded by someone else, and only your own uploads can be attached: ' +
  `upload it again (id ${id}).`;

export const lostClaimMessage = (id: string) =>
  `A file to attach was just attached or removed by another request: upload it again (id ${id}).`;

function refusalOf(file: LinkableAttachment | undefined, id: string, tokenId: string | null) {
  if (!file) return invalidInput(missingFileMessage(id));

  if (file.ticketId !== null || file.activityId !== null) {
    return invalidInput(attachedFileMessage(id));
  }

  return file.uploadedByTokenId === tokenId ? null : forbidden(othersFileMessage(id));
}

// A new ticket or comment takes only pending uploads its own caller made: a file already on a
// ticket or comment would move, and deleting the comment would then delete the person's file
// (PT-279). `files` are the ones the caller's user reaches; the first id refused names the reason.
export function linkRefusal(
  ids: readonly string[],
  files: readonly LinkableAttachment[],
  tokenId: string | null,
): AppError | null {
  const byId = new Map(files.map((file) => [file.id, file]));
  for (const id of ids) {
    const refusal = refusalOf(byId.get(id), id, tokenId);
    if (refusal) return refusal;
  }

  return null;
}
