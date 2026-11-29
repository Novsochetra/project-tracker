import {
  FILE_NAME_HEADER,
  type Activity,
  type Attachment,
  type ErrorBody,
  type TicketDetail,
} from '@tracker/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApiToken } from '../../src/auth/apiTokens';
import { addUser, caller, type Auth, type Caller } from '../helpers/callers';
import { DIALECTS, useTestServer } from '../helpers/server';

const missing = (id: string): ErrorBody => ({
  error: {
    code: 'invalid_input',
    message: `A file to attach was not found: upload it again (id ${id}).`,
  },
});

const taken = (id: string): ErrorBody => ({
  error: {
    code: 'invalid_input',
    message:
      'A file to attach is already on a ticket or a comment, and only a new upload can be ' +
      `attached: upload it again (id ${id}).`,
  },
});

const notYours = (id: string): ErrorBody => ({
  error: {
    code: 'forbidden',
    message:
      'A file to attach was uploaded by someone else, and only your own uploads can be ' +
      `attached: upload it again (id ${id}).`,
  },
});

interface Where {
  ticketId: string | null;
  activityId: string | null;
}

// PT-279: an agent's comment naming a file on the person's ticket (attachmentIds) moved the file
// onto the agent's comment, so deleting that comment later deleted the person's file. A pending
// upload of the person, or of another agent, could be taken the same way.
describe.each(DIALECTS)('regression: an agent takes the person’s file (%s)', (dialect) => {
  const api = useTestServer(dialect);
  let owner: { person: Auth; agent: Auth };
  let person: Caller;
  let tokenAgent: Caller;
  let otherAgent: Caller;
  let otherAuth: Auth;

  const upload = async (auth: Auth, ticketKey?: string): Promise<string> => {
    const query = ticketKey ? `?ticketKey=${ticketKey}` : '';
    const response = await api.app.request(`/api/attachments${query}`, {
      method: 'POST',
      headers: {
        ...(auth.cookie ? { cookie: auth.cookie } : {}),
        ...(auth.token ? { authorization: `Bearer ${auth.token}` } : {}),
        'content-type': 'text/plain',
        [FILE_NAME_HEADER]: 'a.txt',
      },
      body: 'notes',
    });
    expect(response.status).toBe(201);

    return ((await response.json()) as Attachment).id;
  };

  const where = async (id: string): Promise<Where | undefined> =>
    api.db
      .selectFrom('attachments')
      .select(['ticketId', 'activityId'])
      .where('id', '=', id)
      .executeTakeFirst();

  const comments = async () =>
    (await person<TicketDetail>('GET', '/api/tickets/MOB-1')).body.activity.filter(
      (entry) => entry.type === 'comment',
    );

  const comment = (as: Caller, attachmentIds: string[]) =>
    as<Activity | ErrorBody>('POST', '/api/tickets/MOB-1/comments', {
      text: 'Here it is',
      attachmentIds,
    });

  beforeEach(async () => {
    const added = await addUser(api.db, 'owner@example.com', Date.now(), 'owner');
    const second = await createApiToken(api.db, added.id, 'second laptop', Date.now());
    owner = added;
    otherAuth = { token: second.secret };
    person = caller(() => api.app, added.person);
    tokenAgent = caller(() => api.app, added.agent);
    otherAgent = caller(() => api.app, otherAuth);
    await person('POST', '/api/projects', { name: 'Mobile', key: 'MOB' });
    await person('POST', '/api/projects/MOB/tickets', { title: 'Crash' });
    await person('POST', '/api/projects/MOB/tickets', { title: 'Login' });
  });

  it('refuses a file on the ticket and leaves it there', async () => {
    const ticketFile = await upload(owner.person, 'MOB-1');
    const before = await where(ticketFile);

    expect(await comment(tokenAgent, [ticketFile])).toEqual({
      status: 400,
      body: taken(ticketFile),
    });
    expect(await where(ticketFile)).toEqual(before);
    expect(await comments()).toEqual([]);
  });

  it('refuses a file on another ticket or on the person’s comment', async () => {
    const otherTicketFile = await upload(owner.person, 'MOB-2');
    const commentFile = await upload(owner.person);
    await comment(person, [commentFile]);
    const before = await where(commentFile);

    for (const id of [otherTicketFile, commentFile]) {
      expect(await comment(tokenAgent, [id]), id).toEqual({ status: 400, body: taken(id) });
    }

    expect(await where(commentFile)).toEqual(before);
    expect((await comments()).map((entry) => entry.attachments.map((file) => file.id))).toEqual([
      [commentFile],
    ]);
  });

  it('refuses a pending upload another caller made', async () => {
    const personsFile = await upload(owner.person);
    const agentsFile = await upload(owner.agent);
    const pending = { ticketId: null, activityId: null };

    expect(await comment(tokenAgent, [personsFile])).toEqual({
      status: 403,
      body: notYours(personsFile),
    });
    expect(await comment(otherAgent, [agentsFile])).toEqual({
      status: 403,
      body: notYours(agentsFile),
    });
    expect(await comment(person, [agentsFile])).toEqual({
      status: 403,
      body: notYours(agentsFile),
    });
    expect(await where(personsFile)).toEqual(pending);
    expect(await where(agentsFile)).toEqual(pending);
    expect(await comments()).toEqual([]);
  });

  it('refuses a new ticket naming a file it may not take', async () => {
    const ticketFile = await upload(owner.person, 'MOB-1');
    const personsFile = await upload(owner.person);
    const create = (attachmentIds: string[]) =>
      tokenAgent('POST', '/api/projects/MOB/tickets', { title: 'Mine', attachmentIds });

    expect(await create([ticketFile])).toEqual({ status: 400, body: taken(ticketFile) });
    expect(await create([personsFile])).toEqual({ status: 403, body: notYours(personsFile) });
    expect(await where(personsFile)).toEqual({ ticketId: null, activityId: null });
    expect((await person<unknown[]>('GET', '/api/projects/MOB/tickets')).body).toHaveLength(2);
  });

  // A create repeating a client id attaches the files the ticket lacks (attachLaterUploads).
  it('refuses a repeat of the person’s client id naming a file it may not take', async () => {
    const firstFile = await upload(owner.person);
    const ticket = { title: 'Captured', clientId: 'capture-1' };
    const first = await person<TicketDetail['ticket']>('POST', '/api/projects/MOB/tickets', {
      ...ticket,
      attachmentIds: [firstFile],
    });
    expect(first.status).toBe(201);
    const personsFile = await upload(owner.person);
    const commentFile = await upload(owner.person);
    await person('POST', `/api/tickets/${first.body.key}/comments`, {
      text: 'Here it is',
      attachmentIds: [commentFile],
    });
    const attachmentIds = [firstFile, personsFile, commentFile];
    const before = await Promise.all(attachmentIds.map(where));
    const repeat = (ids: string[]) =>
      tokenAgent('POST', '/api/projects/MOB/tickets', { ...ticket, attachmentIds: ids });

    expect(await repeat([firstFile, personsFile])).toEqual({
      status: 403,
      body: notYours(personsFile),
    });
    expect(await repeat([firstFile, commentFile])).toEqual({
      status: 400,
      body: taken(commentFile),
    });
    expect(await Promise.all(attachmentIds.map(where))).toEqual(before);
    expect(before[1]).toEqual({ ticketId: null, activityId: null });

    const agentsFile = await upload(owner.agent);
    const own = await repeat([firstFile, agentsFile]);
    expect(own.status).toBe(201);
    expect((own.body as TicketDetail['ticket']).key).toBe(first.body.key);
    expect((await where(agentsFile))?.ticketId).toBe(first.body.id);
  });

  it('refuses an id that does not exist, or another user’s file, as missing', async () => {
    const stranger = await addUser(api.db, 'b@example.com', Date.now() + 1);
    const strangersFile = await upload(stranger.person);

    for (const id of ['no-such-file', strangersFile]) {
      expect(await comment(tokenAgent, [id]), id).toEqual({ status: 400, body: missing(id) });
    }

    expect(await where(strangersFile)).toEqual({ ticketId: null, activityId: null });
  });

  it('attaches nothing when one of the files is refused', async () => {
    const own = await upload(owner.agent);
    const ticketFile = await upload(owner.person, 'MOB-1');

    expect(await comment(tokenAgent, [own, ticketFile])).toEqual({
      status: 400,
      body: taken(ticketFile),
    });
    expect(await where(own)).toEqual({ ticketId: null, activityId: null });
    expect(await comments()).toEqual([]);
  });

  it('attaches each caller’s own uploads, and a file named twice once', async () => {
    const agentsFile = await upload(owner.agent);
    const personsFile = await upload(owner.person);

    const byAgent = await comment(tokenAgent, [agentsFile, agentsFile]);
    expect(byAgent.status).toBe(201);
    expect((byAgent.body as Activity).attachments.map((file) => file.id)).toEqual([agentsFile]);

    const byPerson = await comment(person, [personsFile]);
    expect(byPerson.status).toBe(201);
    expect((byPerson.body as Activity).attachments.map((file) => file.id)).toEqual([personsFile]);
  });

  // Only a new comment or ticket takes attachment ids; every other write ignores them.
  it('moves no file through any other route that writes', async () => {
    const ticketFile = await upload(owner.person, 'MOB-1');
    const personsFile = await upload(owner.person);
    const commentFile = await upload(owner.person);
    const commentId = ((await comment(person, [commentFile])).body as Activity).id;
    const attachmentIds = [ticketFile, personsFile, commentFile];
    const places = async () => Promise.all(attachmentIds.map(where));
    const before = await places();
    const { statusId } = (await person<TicketDetail>('GET', '/api/tickets/MOB-1')).body.ticket;
    const review = { verdict: 'approved', rating: 5, summary: 'Ok' };
    const writes: [Caller, string, string, object][] = [
      [tokenAgent, 'POST', '/api/tickets/MOB-1/move', { statusId }],
      [tokenAgent, 'POST', '/api/tickets/MOB-1/claim', {}],
      [tokenAgent, 'PATCH', '/api/tickets/MOB-1', { title: 'Crash on start' }],
      [tokenAgent, 'POST', '/api/tickets/MOB-1/questions', { question: 'Which build?' }],
      [tokenAgent, 'POST', '/api/tickets/MOB-1/submit', { summary: 'Fixed' }],
      [otherAgent, 'POST', '/api/tickets/MOB-1/review', review],
      [person, 'PATCH', `/api/activity/${commentId}`, { text: 'Edited' }],
    ];

    for (const [as, method, path, body] of writes) {
      const answer = await as(method, path, { ...body, attachmentIds });
      expect(answer.status, `${method} ${path}`).toBeLessThan(300);
    }

    expect(await places()).toEqual(before);
    const detail = (await person<TicketDetail>('GET', '/api/tickets/MOB-1')).body;
    expect(detail.attachments.map((file) => file.id)).toEqual([ticketFile]);
    const withFiles = detail.activity.filter((entry) => entry.attachments.length > 0);
    expect(withFiles.map((entry) => entry.id)).toEqual([commentId]);
  });

  it('gives a pending upload to one of two comments that claim it at once', async () => {
    const file = await upload(owner.agent);

    const answers = await Promise.all([comment(tokenAgent, [file]), comment(tokenAgent, [file])]);

    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 400]);
    const written = await comments();
    expect(written.map((entry) => entry.attachments.map((attached) => attached.id))).toEqual([
      [file],
    ]);
  });
});
