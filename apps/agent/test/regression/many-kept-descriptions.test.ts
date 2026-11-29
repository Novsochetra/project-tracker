import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { TICKET_DESCRIPTION_MAX } from '@tracker/shared';
import { afterEach, describe, expect, it } from 'vitest';
import type { TrackerApi } from '../../src/client';
import { runCli } from '../../src/cli/run';
import { TICKET_TEXT_BOUND_CHARS } from '../../src/format/ticket';
import { createMcpServer } from '../../src/server';
import { fakeClient, returns } from '../fakeClient';
import { activity, at, attachment, detail, ticket } from '../fixtures';
import { memoryStore } from '../memoryStore';

// Every agent edit kept the whole old description, and get_ticket printed each one in full, so a
// long description edited many times pushed the ticket past an agent's tool-result limit (PT-280).
const longText = (word: string): string => {
  const line = `${word} of a long description, one line of many.\n`;

  return line
    .repeat(Math.ceil(TICKET_DESCRIPTION_MAX / line.length))
    .slice(0, TICKET_DESCRIPTION_MAX);
};

const keptEdits = Array.from({ length: 20 }, (_, index) =>
  activity({
    id: `edit${index}`,
    actor: { kind: 'agent', name: 'Claude' },
    text: `changed the description\n${longText(`Version ${index}`)}`,
    createdAt: at(3, 9, index),
  }),
);

const textFiles = ['a', 'b', 'c'].map((id) =>
  attachment({ id, fileName: `${id}.log`, mimeType: 'text/plain', width: null, height: null }),
);

const tracker = fakeClient({
  getTicket: returns(
    detail({
      ticket: ticket({ description: longText('Current') }),
      attachments: textFiles,
      activity: [activity(), ...keptEdits],
    }),
  ),
  fetchAttachmentText: returns('log line\n'.repeat(4_000)),
  attachmentFileUrl: (id) => `http://t:1/api/attachments/${id}/file`,
});

let mcp: Client | undefined;

afterEach(async () => {
  await mcp?.close();
  mcp = undefined;
});

async function getTicketText(api: TrackerApi): Promise<string> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  mcp = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([createMcpServer(api).connect(serverTransport), mcp.connect(clientTransport)]);
  const result = await mcp.callTool({ name: 'get_ticket', arguments: { ticket: 'MOB-3' } });

  return (result.content as { type: string; text?: string }[])
    .map((block) => block.text ?? '')
    .join('\n');
}

async function trackerShow(api: TrackerApi): Promise<string> {
  const stdout: string[] = [];
  await runCli(['show', 'MOB-3'], {
    env: {},
    store: memoryStore(),
    stdout: (text) => stdout.push(text),
    stderr: () => undefined,
    connect: () => api,
  });

  return stdout.join('\n');
}

describe('a long description that agents edited 20 times', () => {
  it('has a bound of 120,000 characters for the whole ticket text', () => {
    expect(TICKET_TEXT_BOUND_CHARS).toBe(120_000);
  });

  it('keeps get_ticket under the bound, still listing every edit', async () => {
    const text = await getTicketText(tracker);
    expect(text.length).toBeLessThan(TICKET_TEXT_BOUND_CHARS);
    expect(text).toContain(longText('Current'));
    expect(text.match(/- Claude changed the description · /g)).toHaveLength(20);
    expect(
      text.match(/The old description \(50,000 characters\) is kept in the app/g),
    ).toHaveLength(19);
  });

  it('keeps tracker show under the bound, still listing every edit', async () => {
    const text = await trackerShow(tracker);
    expect(text.length).toBeLessThan(TICKET_TEXT_BOUND_CHARS);
    expect(text.match(/- Claude changed the description · /g)).toHaveLength(20);
  });
});
