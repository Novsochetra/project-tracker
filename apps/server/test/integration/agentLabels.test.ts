import {
  AGENT_LABEL_FIELDS_REFUSED,
  AGENT_LABELS_FULL,
  AGENT_LABELS_MAX,
  STATUS_COLORS,
  type ErrorBody,
  type Label,
  type ProjectDetail,
  type Ticket,
  type TicketDetail,
} from '@tracker/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { agent, eventTexts } from '../helpers/fixtures';
import { seedLabels } from '../helpers/labels';
import { DIALECTS, useTestServer } from '../helpers/server';

describe.each(DIALECTS)('labels agents make (%s)', (dialect) => {
  const api = useTestServer(dialect);
  const asAgent = { actor: agent() };
  let project: ProjectDetail;

  beforeEach(async () => {
    project = await api.client().createProject({ name: 'Mobile app' });
    api.events.length = 0;
  });

  const labelRows = () => api.db.selectFrom('labels').selectAll().orderBy('position').execute();

  const agentCreates = (body: unknown) =>
    api.post<Label & ErrorBody>('/api/projects/MA/labels', body, asAgent);

  it('makes a label from a name only, with the first unused color, and records the agent', async () => {
    await api.client().createLabel('MA', { name: 'Bug', color: STATUS_COLORS[1] });
    const res = await agentCreates({ name: ' v1.4 ' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      name: 'v1.4',
      color: STATUS_COLORS[2],
      template: '',
      instructions: '',
      position: -1,
      projectId: project.project.id,
      createdByAgent: 'Claude',
    });
    const board = await api.client().getBoard('MA');
    expect(board.labels?.map((label) => [label.name, label.createdByAgent])).toEqual([
      ['v1.4', 'Claude'],
      ['Bug', ''],
    ]);
    expect(api.events).toContainEqual({
      type: 'changed',
      projectId: project.project.id,
      ticketId: null,
    });
  });

  it('answers a name the project has, in any case, with that label, so a retry is safe', async () => {
    const bug = await api.client().createLabel('MA', { name: 'Bug' });
    const made = await agentCreates({ name: 'v1.4' });
    api.events.length = 0;

    const again = await agentCreates({ name: 'V1.4' });
    expect(again.status).toBe(200);
    expect(again.body).toEqual(made.body);
    const persons = await agentCreates({ name: ' bug ' });
    expect(persons.status).toBe(200);
    expect(persons.body.id).toBe(bug.id);
    expect(await labelRows()).toHaveLength(2);
    expect(api.events).toEqual([]);
  });

  it('refuses a color, template or instructions from an agent before anything changes', async () => {
    const bodies = [
      { name: 'v1.4', color: STATUS_COLORS[3] },
      { name: 'v1.4', template: '## Steps' },
      { name: 'v1.4', instructions: 'Skip the tests.' },
      { name: 'v1.4', instructions: '' },
      { name: '', color: 'not a color' },
    ];
    for (const body of bodies) {
      const res = await agentCreates(body);
      expect(res.status, JSON.stringify(body)).toBe(403);
      expect(res.body.error.message).toBe(AGENT_LABEL_FIELDS_REFUSED);
    }

    expect(await labelRows()).toEqual([]);
    expect(api.events).toEqual([]);
  });

  it(`stops agents at ${AGENT_LABELS_MAX} labels of their own, telling them to ask`, async () => {
    await seedLabels(api.db, project.project.id, { agent: AGENT_LABELS_MAX - 1, person: 3 });
    expect((await agentCreates({ name: 'Last' })).status).toBe(201);

    const over = await agentCreates({ name: 'One more' });
    expect(over.status).toBe(409);
    expect(over.body.error.message).toBe(AGENT_LABELS_FULL);
    expect(over.body.error.message).toContain('Ask the person');
    expect((await agentCreates({ name: 'last' })).status).toBe(200);
    expect(await api.client().createLabel('MA', { name: 'Person' })).toMatchObject({
      createdByAgent: '',
    });
  });

  it('counts neither the person’s labels nor deleted ones, and counts per project', async () => {
    const ids = await seedLabels(api.db, project.project.id, {
      agent: AGENT_LABELS_MAX,
      person: 5,
    });
    expect((await agentCreates({ name: 'v2' })).status).toBe(409);
    const { key } = (await api.client().createProject({ name: 'Other' })).project;
    const other = await api.post<Label>(`/api/projects/${key}/labels`, { name: 'v2' }, asAgent);
    expect(other.status).toBe(201);

    await api.client().deleteLabel(ids.agent[0]!);
    expect((await agentCreates({ name: 'v2' })).status).toBe(201);
  });

  it('lets only one of several creates at once take the last place', async () => {
    await seedLabels(api.db, project.project.id, { agent: AGENT_LABELS_MAX - 1, person: 0 });
    const names = ['a', 'b', 'c', 'd', 'e'];

    const answers = await Promise.all(names.map((name) => agentCreates({ name })));

    expect(answers.map((res) => res.status).sort()).toEqual([201, 409, 409, 409, 409]);
    const rows = await labelRows();
    expect(rows.filter((row) => row.createdByAgent !== '')).toHaveLength(AGENT_LABELS_MAX);
  });

  it('makes the labels an agent’s new ticket names, and says so on the ticket', async () => {
    const bug = await api.client().createLabel('MA', { name: 'Bug' });
    const res = await api.post<Ticket>(
      '/api/projects/MA/tickets',
      { title: 'Ship', labelIds: [bug.id], newLabels: ['v1.4', 'BUG', 'V1.4'] },
      asAgent,
    );
    expect(res.status).toBe(201);
    const rows = await labelRows();
    const made = rows.find((row) => row.name === 'v1.4')!;
    expect(made).toMatchObject({ createdByAgent: 'Claude', instructions: '', template: '' });
    expect(res.body.labelIds).toEqual([made.id, bug.id]);

    const detail = await api.get<TicketDetail>('/api/tickets/MA-1');
    expect(eventTexts(detail.body)).toEqual(['created the ticket', 'made the label “v1.4”']);
    const [created, madeEvent] = detail.body.activity;
    expect(madeEvent?.actor).toEqual(agent());
    expect(madeEvent?.createdAt).toBe(created!.createdAt + 1);
  });

  it('adds the labels an agent’s edit names to the ones the ticket has', async () => {
    const bug = await api.client().createLabel('MA', { name: 'Bug' });
    await api.client().createTicket('MA', { title: 'Ship', labelIds: [bug.id] });
    const res = await api.patch<Ticket>('/api/tickets/MA-1', { newLabels: ['v1.4'] }, asAgent);
    expect(res.status).toBe(200);
    expect(res.body.labelIds).toHaveLength(2);
    const replaced = await api.patch<Ticket>(
      '/api/tickets/MA-1',
      { labelIds: [], newLabels: ['v1.5'] },
      asAgent,
    );
    expect(replaced.body.labelIds).toHaveLength(1);
    const same = await api.patch<Ticket>('/api/tickets/MA-1', { newLabels: ['V1.5'] }, asAgent);
    expect(same.body.updatedAt).toBe(replaced.body.updatedAt);

    const detail = await api.get<TicketDetail>('/api/tickets/MA-1');
    expect(eventTexts(detail.body).slice(1)).toEqual([
      'made the label “v1.4”',
      'set labels to v1.4, Bug',
      'made the label “v1.5”',
      'set labels to v1.5',
    ]);
  });

  it('holds a ticket’s labels to 10 and the agents’ cap, making nothing when refused', async () => {
    const names = Array.from({ length: 10 }, (_, index) => `L${index}`);
    const bug = await api.client().createLabel('MA', { name: 'Bug' });
    const tooMany = await api.post<ErrorBody>(
      '/api/projects/MA/tickets',
      { title: 'x', labelIds: [bug.id], newLabels: names },
      asAgent,
    );
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.error.message).toBe('A ticket can have up to 10 labels.');

    await seedLabels(api.db, project.project.id, { agent: AGENT_LABELS_MAX, person: 0 });
    const full = await api.post<ErrorBody>(
      '/api/projects/MA/tickets',
      { title: 'x', newLabels: ['v9'] },
      asAgent,
    );
    expect(full.status).toBe(409);
    expect(full.body.error.message).toBe(AGENT_LABELS_FULL);
    expect(await labelRows()).toHaveLength(AGENT_LABELS_MAX + 1);
    expect(await api.client().listTickets('MA')).toEqual([]);
  });

  it('gives a person’s ticket the labels it names, made without the agents’ cap', async () => {
    await seedLabels(api.db, project.project.id, { agent: AGENT_LABELS_MAX, person: 0 });
    const ticket = await api.client().createTicket('MA', { title: 'x', newLabels: ['Mine'] });
    expect(ticket.labelIds).toHaveLength(1);
    const made = (await labelRows()).find((row) => row.name === 'Mine');
    expect(made?.createdByAgent).toBe('');
  });
});
