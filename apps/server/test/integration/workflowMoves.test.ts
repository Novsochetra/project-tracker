import type { ErrorBody, ProjectDetail, Workflow } from '@tracker/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { agent, eventTexts, statusOf } from '../helpers/fixtures';
import { DIALECTS, useTestServer } from '../helpers/server';
import { drawWorkflow, stepIdOfTicket, stepNamed } from '../helpers/workflow';

// Workflow canvas §3: a move names a status, a step, or both, and is held to no arrow; §1.2's Done
// rules still hold for agents.
describe.each(DIALECTS)('moves to a workflow step (%s)', (dialect) => {
  const api = useTestServer(dialect);
  const claude = () => api.client(agent());
  let project: ProjectDetail;
  let workflow: Workflow;
  let ticketId: string;

  const step = (name: string) => stepNamed(workflow, name).id;
  const status = (category: Parameters<typeof statusOf>[1]) => statusOf(project, category).id;

  beforeEach(async () => {
    project = await api.client().createProject({ name: 'Mobile', key: 'MOB' });
    workflow = await drawWorkflow(api.client(), 'MOB', {
      steps: {
        'To do': 'To do',
        'Write tests': 'In progress',
        Implement: 'In progress',
        'Need review': 'Need review',
        Reviewed: 'Reviewed',
        Done: 'Done',
        Shipped: 'Done',
      },
      arrows: [['To do', 'claim', 'Write tests']],
    });
    ticketId = (await api.client().createTicket('MOB', { title: 'Crash' })).id;
  });

  it('puts the ticket at a step and its status, for a person or an agent', async () => {
    const moved = await api.client().updateTicket('MOB-1', { stepId: step('Implement') });
    expect(moved).toMatchObject({ statusId: status('in_progress'), stepId: step('Implement') });

    const back = await claude().updateTicket('MOB-1', { stepId: step('Write tests') });
    expect(back).toMatchObject({ statusId: status('in_progress'), stepId: step('Write tests') });
    expect(back.rank).toBe(moved.rank);
    expect(eventTexts(await api.client().getTicket('MOB-1')).slice(-2)).toEqual([
      'changed status to In progress › Implement',
      'changed step to Write tests',
    ]);

    const again = await claude().moveTicket('MOB-1', {
      statusId: status('in_review'),
      stepId: step('Need review'),
    });
    expect(again).toMatchObject({ statusId: status('in_review'), stepId: step('Need review') });
  });

  it('changes nothing when the ticket is at the step already', async () => {
    const before = await api.client().getTicket('MOB-1');

    await api.client().updateTicket('MOB-1', { stepId: step('To do') });
    expect(await api.client().getTicket('MOB-1')).toEqual(before);
  });

  it('lands at the first step of a status named without a step', async () => {
    await api.client().updateTicket('MOB-1', { stepId: step('Implement') });

    await claude().updateTicket('MOB-1', { statusId: status('in_review') });
    expect(await stepIdOfTicket(api.db, ticketId)).toBeNull();
  });

  it('refuses a step and a status that disagree', async () => {
    for (const [method, path] of [
      ['patch', '/api/tickets/MOB-1'],
      ['post', '/api/tickets/MOB-1/move'],
    ] as const) {
      const body = { statusId: status('todo'), stepId: step('Implement') };
      const res = await api[method]<ErrorBody>(path, body);
      expect(res.status, path).toBe(400);
      expect(res.body.error.message).toBe(
        'The step Implement is in In progress, not in the status named.',
      );
    }
  });

  it("never finds another project's step, or one that isn't there", async () => {
    await api.client().createProject({ name: 'Other', key: 'OTH' });
    const other = (await api.client().getWorkflow('OTH')).steps[1]!.id;
    const before = await api.client().getTicket('MOB-1');

    for (const stepId of [other, 'no-such-step']) {
      const patched = await api.patch<ErrorBody>('/api/tickets/MOB-1', { stepId });
      expect(patched.status).toBe(404);
      expect(patched.body.error.message).toBe('Step was not found in this project.');
      const body = { statusId: status('in_progress'), stepId };
      expect((await api.post('/api/tickets/MOB-1/move', body, { actor: agent() })).status).toBe(
        404,
      );
    }

    expect(await api.client().getTicket('MOB-1')).toEqual(before);
  });

  it('still keeps agents out of Done, at any of its steps', async () => {
    for (const stepId of [step('Done'), step('Shipped')]) {
      await expect(claude().updateTicket('MOB-1', { stepId })).rejects.toMatchObject({
        status: 403,
      });
    }

    await api.client().updateTicket('MOB-1', { stepId: step('Done') });
    await expect(claude().updateTicket('MOB-1', { stepId: step('Shipped') })).rejects.toMatchObject(
      { status: 403 },
    );
    expect(await api.client().updateTicket('MOB-1', { stepId: step('Shipped') })).toMatchObject({
      stepId: step('Shipped'),
    });
  });

  it('reopens a ticket out of Done to the step or the first step named', async () => {
    await api.client().updateTicket('MOB-1', { stepId: step('Shipped') });
    await expect(
      claude().updateTicket('MOB-1', { stepId: step('Implement') }),
    ).rejects.toMatchObject({ status: 403 });

    const reopened = await claude().updateTicket('MOB-1', {
      stepId: step('Implement'),
      reopen: true,
    });
    expect(reopened).toMatchObject({ statusId: status('in_progress'), stepId: step('Implement') });

    await api.client().updateTicket('MOB-1', { stepId: step('Done') });
    await claude().moveTicket('MOB-1', { statusId: status('in_progress'), reopen: true });
    expect(await stepIdOfTicket(api.db, ticketId)).toBeNull();
  });
});
