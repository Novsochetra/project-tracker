import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { APP_VERSION } from '@tracker/shared';
import { z } from 'zod';
import type { TrackerApi } from './client';
import { PROMPTS } from './prompts';
import type { PromptDefinition } from './prompts/prompt';
import { TOOLS } from './tools';
import { callTool } from './tools/call';
import type { Tool } from './tools/tool';
import { keepCallAlive } from './tools/keepCallAlive';

export const SERVER_NAME = 'tracker';

const INSTRUCTIONS =
  "The user's project tracker. Each project's workflow has steps with instructions, joined by moves " +
  '(by default To do → In progress → Need review → Reviewed → Done). A ticket shows its Step block: the ' +
  "step's instructions and the moves from there. Workers: claim_next_ticket (or claim_ticket), follow the " +
  "step's instructions, add_comment for decisions and blockers, then take a move it lists, usually " +
  'submit_for_review. Reviewers: list_tickets with reviewable true, get_ticket, verify the changes, then ' +
  'review_ticket. Agents never move tickets to Done; only a person does.';

function registerTool(server: McpServer, tool: Tool, client: TrackerApi): void {
  server.registerTool(
    tool.name,
    {
      description: tool.description,
      inputSchema: tool.input,
      annotations: { readOnlyHint: tool.readOnly },
    },
    async (input, extra) => {
      // ask_person waits for the person far longer than an MCP client's idle timeout.
      const stop = keepCallAlive(extra._meta?.progressToken, extra.sendNotification);
      try {
        return await callTool(tool, client, input, { signal: extra.signal });
      } finally {
        stop();
      }
    },
  );
}

function registerPrompt(server: McpServer, prompt: PromptDefinition): void {
  server.registerPrompt(
    prompt.name,
    {
      title: prompt.title,
      description: prompt.description,
      argsSchema: { project: z.string().optional().describe('Project key, e.g. MOB.') },
    },
    ({ project }) => ({
      description: prompt.description,
      messages: [{ role: 'user', content: { type: 'text', text: prompt.text(project) } }],
    }),
  );
}

export function createMcpServer(client: TrackerApi): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: APP_VERSION },
    { instructions: INSTRUCTIONS },
  );
  for (const tool of TOOLS) registerTool(server, tool, client);
  for (const prompt of PROMPTS) registerPrompt(server, prompt);

  return server;
}
