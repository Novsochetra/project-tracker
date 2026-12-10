import { attachmentKind, type TicketDetail } from '@tracker/shared';
import type { TrackerApi } from '../client';
import { ticketFiles, type FileView } from '../format/attachments';
import { ticketStepText } from '../format/step';
import { formatTicket } from '../format/ticket';
import { loadWorkflow } from '../workflow/load';
import { ticketImages } from './images';
import { loadTextFiles } from './textFiles';
import type { ToolReply } from './tool';

async function fileView(client: TrackerApi, detail: TicketDetail): Promise<FileView> {
  const textFiles = ticketFiles(detail).filter((file) => attachmentKind(file.mimeType) === 'text');

  return {
    texts: await loadTextFiles(client, textFiles),
    fileUrl: (file) => client.attachmentFileUrl(file.id),
    usesToken: client.usesToken ?? false,
  };
}

export async function ticketReply(
  client: TrackerApi,
  detail: TicketDetail,
  intro?: string,
): Promise<ToolReply> {
  const [view, workflow] = await Promise.all([
    fileView(client, detail),
    loadWorkflow(client, detail.project.key),
  ]);
  const text = formatTicket(detail, view, ticketStepText(detail.ticket, workflow));

  return {
    text: intro ? `${intro}\n\n${text}` : text,
    data: detail,
    images: ticketImages(detail),
  };
}
