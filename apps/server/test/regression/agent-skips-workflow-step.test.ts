import { beforeEach, describe, expect, it } from 'vitest';
import { agent } from '../helpers/fixtures';
import { DIALECTS, useTestServer } from '../helpers/server';
import { drawWorkflow } from '../helpers/workflow';

// Workflow canvas §3: before the graph was enforced, an agent's submit or review went wherever the
// status categories said, so an agent could skip a step the person drew ("Write tests") or approve
// work that never reached review. A call with no arrow is refused and changes nothing.
describe.each(DIALECTS)('regression: an agent skips a workflow step (%s)', (dialect) => {
  const api = useTestServer(dialect);
  const claude = () => api.client(agent());

  beforeEach(async () => {
    await api.client().createProject({ name: 'Mobile', key: 'MOB' });
    await drawWorkflow(api.client(), 'MOB', {
      steps: {
        'To do': 'To do',
        'Write tests': 'In progress',
        Implement: 'In progress',
        'Need review': 'Need review',
        Reviewed: 'Reviewed',
        Done: 'Done',
      },
      arrows: [
        ['To do', 'claim', 'Write tests'],
        ['Write tests', 'submit', 'Implement', 'the tests fail'],
        ['Implement', 'submit', 'Need review'],
        ['Need review', 'approve', 'Reviewed'],
        ['Need review', 'request_changes', 'Implement'],
      ],
    });
    await api.client().createTicket('MOB', { title: 'Crash' });
    await claude().claimTicket('MOB-1');
  });

  it('refuses a submit past the step the arrows lead to, and writes no report', async () => {
    const before = await api.client().getTicket('MOB-1');

    await expect(
      claude().submitForReview('MOB-1', { summary: 'Done', to: 'Need review' }),
    ).rejects.toMatchObject({
      status: 409,
      message:
        'MOB-1 is at Write tests, and no submit arrow leads from there to Need review. From ' +
        'there an agent can: submit → Implement (when the tests fail).',
    });
    expect(await api.client().getTicket('MOB-1')).toEqual(before);
  });

  it('refuses a review of a ticket no review arrow leaves, and writes no review', async () => {
    const before = await api.client().getTicket('MOB-1');

    for (const verdict of ['approved', 'changes_requested'] as const) {
      await expect(
        claude().reviewTicket('MOB-1', { verdict, rating: 5, summary: 'Fine' }),
      ).rejects.toMatchObject({ status: 409, code: 'conflict' });
    }

    expect(await api.client().getTicket('MOB-1')).toEqual(before);
  });
});
