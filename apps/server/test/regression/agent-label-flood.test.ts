import {
  AGENT_LABELS_FULL,
  AGENT_LABELS_MAX,
  type ErrorBody,
  type Label,
  type ProjectBoard,
} from '@tracker/shared';
import type { KyselyPlugin } from 'kysely';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { addUser, caller } from '../helpers/callers';
import { DIALECTS, useTestServer } from '../helpers/server';

// Once agents could make labels, a loop, or a prompt hidden in a ticket, could fill the person's
// filter menu, picker and Manage labels with them. Agents make at most AGENT_LABELS_MAX per
// project, checked and inserted in one transaction.
describe.each(DIALECTS)('regression: agents flood a project with labels (%s)', (dialect) => {
  const api = useTestServer(dialect);

  async function setUp() {
    const user = await addUser(api.db, 'owner@example.com', Date.now());
    const person = caller(() => api.app, user.person);
    const agent = caller(() => api.app, user.agent);
    await person('POST', '/api/projects', { name: 'Mobile', key: 'MOB' });

    return { person, agent, user };
  }

  it(`holds agents to ${AGENT_LABELS_MAX} labels, by create_label and by a ticket`, async () => {
    const { person, agent } = await setUp();
    for (let index = 0; index < AGENT_LABELS_MAX; index += 1) {
      const res = await agent('POST', '/api/projects/MOB/labels', { name: `v1.${index}` });
      expect(res.status).toBe(201);
    }

    const direct = await agent<ErrorBody>('POST', '/api/projects/MOB/labels', { name: 'v2.0' });
    expect(direct.status).toBe(409);
    expect(direct.body.error.message).toBe(AGENT_LABELS_FULL);
    const viaTicket = await agent<ErrorBody>('POST', '/api/projects/MOB/tickets', {
      title: 'Ship',
      newLabels: ['v2.0'],
    });
    expect(viaTicket.status).toBe(409);
    await agent('POST', '/api/projects/MOB/tickets', { title: 'Ship' });
    const viaEdit = await agent<ErrorBody>('PATCH', '/api/tickets/MOB-1', {
      newLabels: ['v2.0'],
    });
    expect(viaEdit.status).toBe(409);

    const board = await person<ProjectBoard>('GET', '/api/projects/MOB/board');
    expect(board.body.labels).toHaveLength(AGENT_LABELS_MAX);
    expect(board.body.tickets.map((ticket) => ticket.labelIds)).toEqual([[]]);
  });

  it('lets only one of many creates at once past the last place', async () => {
    const { person, agent } = await setUp();
    for (let index = 0; index < AGENT_LABELS_MAX - 1; index += 1) {
      await agent('POST', '/api/projects/MOB/labels', { name: `v1.${index}` });
    }

    const names = Array.from({ length: 8 }, (_, index) => `race-${index}`);
    const answers = await Promise.all(
      names.map((name) => agent<Label>('POST', '/api/projects/MOB/labels', { name })),
    );

    expect(answers.filter((res) => res.status === 201)).toHaveLength(1);
    expect(answers.filter((res) => res.status === 409)).toHaveLength(names.length - 1);
    const board = await person<ProjectBoard>('GET', '/api/projects/MOB/board');
    expect(board.body.labels).toHaveLength(AGENT_LABELS_MAX);
  });

  // SQLite and PGlite run one transaction at a time, so the race above can't happen there. On
  // Postgres it can, unless the project's row is locked before its labels are counted.
  it('locks the project’s row before it counts the labels', async () => {
    const { user } = await setUp();
    const statements: string[] = [];
    const recording: KyselyPlugin = {
      transformQuery: ({ node }) => {
        const table = JSON.stringify(node).match(/"name":"(projects|labels)"/)?.[1] ?? '';
        statements.push(`${node.kind} ${table}`);

        return node;
      },
      transformResult: ({ result }) => Promise.resolve(result),
    };
    const app = createApp({
      db: api.db.withPlugin(recording),
      storage: api.storage,
      events: api.broadcaster,
    });
    const agent = caller(() => app, user.agent);

    expect((await agent('POST', '/api/projects/MOB/labels', { name: 'v1.4' })).status).toBe(201);

    const lock = statements.indexOf('UpdateQueryNode projects');
    const count = statements.indexOf('SelectQueryNode labels');
    expect(lock).toBeGreaterThanOrEqual(0);
    expect(lock).toBeLessThan(count);
  });
});
