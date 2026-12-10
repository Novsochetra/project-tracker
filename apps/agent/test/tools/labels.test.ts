import type { Label } from '@tracker/shared';
import { describe, expect, it, vi } from 'vitest';
import { formatTicket } from '../../src/format/ticket';
import { createLabel } from '../../src/tools/createLabel';
import { createTicket } from '../../src/tools/createTicket';
import { listTickets } from '../../src/tools/listTickets';
import { updateTicket } from '../../src/tools/updateTicket';
import { fakeClient, returns } from '../fakeClient';
import { detail, projectSummary, statuses, ticket } from '../fixtures';
import { run } from './run';

const label = (id: string, name: string, position: number, instructions = ''): Label => ({
  id,
  projectId: 'p1',
  name,
  color: '#B42318',
  template: '',
  instructions,
  position,
  createdAt: 1,
  createdByAgent: '',
});

const bug = label('l-bug', 'Bug', 0, 'Write a failing test first.');
const ui = label('l-ui', 'UI', 1);

const project = (labels?: Label[]) => ({
  project: projectSummary(),
  statuses: statuses(),
  ...(labels ? { labels } : {}),
});

describe('labels in the tools', () => {
  it('create_ticket takes label names, any case, and prints them', async () => {
    const created = ticket({ key: 'MOB-8', labelIds: ['l-bug', 'l-ui'] });
    const createTicketApi = vi.fn(returns(created));
    const client = fakeClient({
      getProject: returns(project([bug, ui])),
      createTicket: createTicketApi,
    });
    const reply = await run(createTicket, client, {
      project: 'MOB',
      title: 'Crash',
      labels: ['ui', ' BUG '],
    });
    expect(createTicketApi).toHaveBeenCalledWith(
      'MOB',
      expect.objectContaining({ labelIds: ['l-ui', 'l-bug'] }),
    );
    expect(reply.text).toBe(
      'Created MOB-8 · To do · High · Crash when rotating the profile screen · labels: Bug, UI',
    );
  });

  it('refuses an unknown label, naming the project’s labels', async () => {
    const createTicketApi = vi.fn();
    const client = fakeClient({
      getProject: returns(project([bug, ui])),
      createTicket: createTicketApi,
    });
    await expect(
      run(createTicket, client, { project: 'MOB', title: 'Crash', labels: ['Bugs'] }),
    ).rejects.toThrow(
      'There is no label named "Bugs". Valid labels: "Bug", "UI". Make it with create_label, or ' +
        'pass create_missing_labels: true (in the CLI: tracker label create, or --create-labels).',
    );
    const older = fakeClient({ getProject: returns(project()), createTicket: createTicketApi });
    await expect(
      run(createTicket, older, { project: 'MOB', title: 'Crash', labels: ['Bug'] }),
    ).rejects.toThrow('This project has no labels yet. Make it with create_label');
    expect(createTicketApi).not.toHaveBeenCalled();
  });

  it('refuses more than 10 labels on a new ticket before asking the tracker', () => {
    const labels = Array.from({ length: 11 }, (_, index) => `L${index}`);
    expect(() => createTicket.input.parse({ project: 'MOB', title: 'Crash', labels })).toThrow(
      'A ticket can have up to 10 labels.',
    );
    // An older ticket may keep more; the tracker holds an edit to its own count.
    expect(updateTicket.input.parse({ ticket: 'MOB-3', labels }).labels).toHaveLength(11);
  });

  it('update_ticket sets the whole set of labels of the ticket’s project', async () => {
    const getProject = vi.fn(returns(project([bug, ui])));
    const updateTicketApi = vi.fn(returns(ticket({ labelIds: [] })));
    const client = fakeClient({ getProject, updateTicket: updateTicketApi });
    const reply = await run(updateTicket, client, { ticket: 'mob-3', labels: ['Bug'] });
    expect(getProject).toHaveBeenCalledWith('MOB');
    expect(updateTicketApi).toHaveBeenCalledWith('MOB-3', { labelIds: ['l-bug'] });
    expect(reply.text).toBe('Updated MOB-3: labels.');
    await run(updateTicket, client, { ticket: 'MOB-3', labels: [] });
    expect(updateTicketApi).toHaveBeenLastCalledWith('MOB-3', { labelIds: [] });
  });

  it('list_tickets filters by a label of the project', async () => {
    const listTicketsApi = vi.fn(returns([ticket({ labelIds: ['l-bug'] })]));
    const client = fakeClient({
      getProject: returns(project([bug, ui])),
      listTickets: listTicketsApi,
    });
    const reply = await run(listTickets, client, { project: 'MOB', label: 'bug' });
    expect(listTicketsApi).toHaveBeenCalledWith('MOB', expect.objectContaining({ label: 'Bug' }));
    expect(reply.text).toContain('· labels: Bug');
    await expect(run(listTickets, client, { project: 'MOB', label: 'Idea' })).rejects.toThrow(
      'There is no label named "Idea".',
    );
  });

  it('get_ticket names the labels and gives their instructions after the project’s', () => {
    const shown = detail({ ticket: ticket({ labelIds: ['l-bug'] }), labels: [bug, ui] });
    const text = formatTicket({
      ...shown,
      project: { ...shown.project, instructions: 'Be brief.' },
    });
    expect(text).toContain('Labels: Bug');
    expect(text).toContain(
      '## Project instructions\nBe brief.\n\n## Instructions for "Bug" tickets\nWrite a failing test first.',
    );
    expect(text.indexOf('Instructions for "Bug"')).toBeLessThan(text.indexOf('## Description'));
  });

  it('create_ticket with create_missing_labels sends the names it lacks to be made', async () => {
    const release = label('l-v14', 'v1.4', -1);
    const getProject = vi
      .fn()
      .mockImplementationOnce(returns(project([bug, ui])))
      .mockImplementationOnce(returns(project([release, bug, ui])));
    const created = ticket({ key: 'MOB-8', labelIds: ['l-v14', 'l-bug'] });
    const createTicketApi = vi.fn(returns(created));
    const client = fakeClient({ getProject, createTicket: createTicketApi });
    const reply = await run(createTicket, client, {
      project: 'MOB',
      title: 'Ship',
      labels: ['bug', ' v1.4 '],
      create_missing_labels: true,
    });
    expect(createTicketApi).toHaveBeenCalledWith(
      'MOB',
      expect.objectContaining({ labelIds: ['l-bug'], newLabels: ['v1.4'] }),
    );
    expect(reply.text).toContain('· labels: v1.4, Bug');
  });

  it('create_ticket sends no newLabels when every label exists', async () => {
    const createTicketApi = vi.fn(returns(ticket()));
    const client = fakeClient({
      getProject: returns(project([bug])),
      createTicket: createTicketApi,
    });
    await run(createTicket, client, {
      project: 'MOB',
      title: 'Crash',
      labels: ['Bug'],
      create_missing_labels: true,
    });
    expect(createTicketApi).toHaveBeenCalledWith(
      'MOB',
      expect.not.objectContaining({ newLabels: expect.anything() }),
    );
  });

  it('update_ticket with create_missing_labels keeps the known ones and names the rest', async () => {
    const release = label('l-v14', 'v1.4', -1);
    const getProject = vi
      .fn()
      .mockImplementationOnce(returns(project([bug, ui])))
      .mockImplementation(returns(project([release, bug, ui])));
    const updated = ticket({ key: 'MOB-3', labelIds: ['l-v14', 'l-ui'] });
    const updateTicketApi = vi.fn(returns(updated));
    const client = fakeClient({ getProject, updateTicket: updateTicketApi });
    const reply = await run(updateTicket, client, {
      ticket: 'MOB-3',
      labels: ['UI', 'v1.4'],
      create_missing_labels: true,
    });
    expect(updateTicketApi).toHaveBeenCalledWith('MOB-3', {
      labelIds: ['l-ui'],
      newLabels: ['v1.4'],
    });
    expect(reply.text).toBe('Updated MOB-3: labels.');
    await expect(run(updateTicket, client, { ticket: 'MOB-3', labels: ['v1.5'] })).rejects.toThrow(
      'There is no label named "v1.5".',
    );
  });

  it('says so when an older tracker saved the ticket without the labels to make', async () => {
    const createTicketApi = vi.fn(returns(ticket({ key: 'MOB-8', labelIds: ['l-bug'] })));
    const older = fakeClient({
      getProject: returns(project([bug, ui])),
      createTicket: createTicketApi,
    });
    const create = { project: 'MOB', title: 'Ship', labels: ['Bug', 'v1.4'] };
    await expect(
      run(createTicket, older, { ...create, create_missing_labels: true }),
    ).rejects.toThrow(
      'MOB-8 was saved without the labels "v1.4": this tracker can\'t make labels yet. ' +
        'Update the tracker, or ask the User to add them.',
    );

    const updateTicketApi = vi.fn(returns(ticket({ key: 'MOB-3', labelIds: [] })));
    const olderEdit = fakeClient({
      getProject: returns(project([bug])),
      updateTicket: updateTicketApi,
    });
    await expect(
      run(updateTicket, olderEdit, {
        ticket: 'MOB-3',
        labels: ['v1.4'],
        create_missing_labels: true,
      }),
    ).rejects.toThrow('MOB-3 was saved without the labels "v1.4"');
  });

  it('create_label makes a label by its name only', async () => {
    const createLabelApi = vi.fn(returns(label('l-v14', 'v1.4', -1)));
    const client = fakeClient({ getProject: returns(project([bug])), createLabel: createLabelApi });
    const reply = await run(createLabel, client, { project: 'mob', name: ' v1.4 ' });
    expect(createLabelApi).toHaveBeenCalledWith('MOB', { name: 'v1.4' });
    expect(reply.text).toBe('Made the label "v1.4" in MOB.');
  });

  it('create_label gives the label the project has, in any case, without making one', async () => {
    const createLabelApi = vi.fn();
    const client = fakeClient({ getProject: returns(project([bug])), createLabel: createLabelApi });
    const reply = await run(createLabel, client, { project: 'MOB', name: 'BUG' });
    expect(createLabelApi).not.toHaveBeenCalled();
    expect(reply).toEqual({ text: 'MOB already has the label "Bug".', data: bug });
  });

  it('create_label takes a name of up to 40 characters and no other field', () => {
    expect(() => createLabel.input.parse({ project: 'MOB', name: 'x'.repeat(41) })).toThrow(
      'A label name can be up to 40 characters.',
    );
    expect(Object.keys(createLabel.input.shape)).toEqual(['project', 'name']);
  });
});
