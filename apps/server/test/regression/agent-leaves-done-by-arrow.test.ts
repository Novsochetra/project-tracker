import { beforeEach, describe, expect, it } from 'vitest';
import { agent, statusOf } from '../helpers/fixtures';
import { DIALECTS, useTestServer } from '../helpers/server';
import { stepNamed } from '../helpers/workflow';

// Workflow canvas 3 review: claim and review moved a ticket wherever an arrow led, so an arrow out
// of a Done step, which validateWorkflow refuses but a graph saved before that rule, or written
// some other way, could still hold, took the person's finished work out of Done with no word from
// them. Leaving Done needs `reopen` whatever the graph says (architecture §1.2).
describe.each(DIALECTS)('regression: an agent leaves Done along an arrow (%s)', (dialect) => {
  const api = useTestServer(dialect);
  const claude = () => api.client(agent());

  beforeEach(async () => {
    const project = await api.client().createProject({ name: 'Mobile', key: 'MOB' });
    const workflow = await api.client().getWorkflow('MOB');
    const from = stepNamed(workflow, 'Done').id;
    const planted = (action: 'claim' | 'approve', to: string, position: number) => ({
      id: `planted-${action}`,
      projectId: project.project.id,
      fromStepId: from,
      toStepId: stepNamed(workflow, to).id,
      action,
      condition: '',
      position,
    });
    await api.db
      .insertInto('workflowArrows')
      .values([planted('claim', 'In progress', 100), planted('approve', 'Reviewed', 101)])
      .execute();
    await api
      .client()
      .createTicket('MOB', { title: 'Shipped', statusId: statusOf(project, 'done').id });
  });

  it('refuses a claim, a claim of the next ticket and a review out of Done', async () => {
    const before = await api.client().getTicket('MOB-1');

    await expect(claude().claimTicket('MOB-1')).rejects.toMatchObject({ status: 403 });
    expect(await claude().claimNext('MOB')).toBeNull();
    await expect(
      claude().reviewTicket('MOB-1', { verdict: 'approved', rating: 5, summary: 'Fine' }),
    ).rejects.toMatchObject({ status: 403 });

    expect(await api.client().getTicket('MOB-1')).toEqual(before);
  });
});
