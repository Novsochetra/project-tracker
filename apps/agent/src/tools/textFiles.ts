import type { Attachment } from '@tracker/shared';
import type { TrackerApi } from '../client';
import { describeError } from '../errors';
import { MAX_TEXT_CHARS, TEXT_BUDGET_CHARS, type TextFile } from '../format/attachments';
import { cutText } from '../format/text';

async function loadText(client: TrackerApi, file: Attachment, room: number): Promise<TextFile> {
  try {
    const text = await client.fetchAttachmentText(file.id);
    return {
      status: 'shown',
      text: cutText(text, Math.min(MAX_TEXT_CHARS, room)),
      fullLength: text.length,
    };
  } catch (error) {
    return { status: 'failed', error: describeError(error) };
  }
}

export async function loadTextFiles(
  client: TrackerApi,
  files: readonly Attachment[],
): Promise<Map<string, TextFile>> {
  const texts = new Map<string, TextFile>();
  let room = TEXT_BUDGET_CHARS;
  for (const file of files) {
    const text: TextFile = room > 0 ? await loadText(client, file, room) : { status: 'skipped' };
    if (text.status === 'shown') room -= text.text.length;
    texts.set(file.id, text);
  }

  return texts;
}
