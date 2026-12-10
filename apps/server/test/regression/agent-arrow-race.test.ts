import type { TrackerClient } from '@tracker/client';
import type { Workflow } from '@tracker/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { agent } from '../helpers/fixtures';
import { racing, type PersonWrite, type RaceWitness } from '../helpers/racing';
import { clientFor, DIALECTS, useTestServer } from '../helpers/server';
import { drawWorkflow, putTicketAtStep, stepNamed } from '../helpers/workflow';

type Call = (claude: TrackerClient) => Promise<unknown>;

// Workflow canvas §3: an agent's claim, submit or review chose its arrow from the step it read.
// Were the write not held to that step too, a person's move to another step of the same status in
// between would be undone by the agent's call, along an arrow that doesn't leave where the ticket
// now is.
describe.each(DIALECTS)(
  'regression: a person moves the ticket while an agent takes an arrow (%s)',
  (dialect) => {
    const api = useTestServer(dialect);
    let workflow: Workflow;
    let ticketId: string;

    const step = (name: string) => stepNamed(workflow, name).id;

    beforeEach(async () => {
      await api.client().createProject({ name: 'Mobile', key: 'MOB' });
      workflow = await drawWorkflow(api.client(), 'MOB', {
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
          ['Write tests', 'submit', 'Implement'],
          ['Implement', 'submit', 'Need review'],
          ['Need review', 'approve', 'Reviewed'],
          ['Need review', 'request_changes', 'Implement'],
        ],
      });
      ticketId = (await api.client().createTicket('MOB', { title: 'Crash' })).id;
    });

    async function refusedWhile(personWrite: PersonWrite, call: Call) {
      const before = await api.client().getTicket('MOB-1');
      const witness: RaceWitness = {};
      const db = racing(api.db, ticketId, personWrite, witness);
      const app = createApp({ db, storage: api.storage, events: api.broadcaster });

      await expect(call(clientFor(app, { actor: agent() }))).rejects.toMatchObject({
        status: 409,
        code: 'conflict',
      });
      // The harness rolls the person's write back with the agent's transaction; on Postgres it
      // commits first, so what counts is that the agent's write found it and left it standing.
      expect(witness.afterWrite).toMatchObject(personWrite);
      expect(await api.client().getTicket('MOB-1')).toEqual(before);
    }

    it('refuses a submit once the person put the ticket at another step of its status', async () => {
      await putTicketAtStep(api.db, ticketId, step('Write tests'));
      await api.db
        .updateTable('tickets')
        .set({ statusId: stepNamed(workflow, 'Write tests').statusId })
        .where('id', '=', ticketId)
        .execute();

      await refusedWhile({ stepId: step('Implement') }, (claude) =>
        claude.submitForReview('MOB-1', { summary: 'Tests written' }),
      );
    });

    it('refuses a claim once the person moved the ticket on', async () => {
      const reviewing = stepNamed(workflow, 'Need review');

      await refusedWhile({ statusId: reviewing.statusId, stepId: reviewing.id }, (claude) =>
        claude.claimTicket('MOB-1'),
      );
    });

    // claim_next_ticket reads the tickets, then the statuses, then the graph, like the other calls.
    it('refuses a claim of the next ticket once the person moved it on', async () => {
      const reviewing = stepNamed(workflow, 'Need review');

      await refusedWhile({ statusId: reviewing.statusId, stepId: reviewing.id }, (claude) =>
        claude.claimNext('MOB'),
      );
    });

    it('refuses a review once the person sent the ticket back a step', async () => {
      const reviewing = stepNamed(workflow, 'Need review');
      await api.db
        .updateTable('tickets')
        .set({ statusId: reviewing.statusId, stepId: reviewing.id })
        .where('id', '=', ticketId)
        .execute();
      const implement = stepNamed(workflow, 'Implement');

      await refusedWhile({ statusId: implement.statusId, stepId: implement.id }, (claude) =>
        claude.reviewTicket('MOB-1', { verdict: 'approved', rating: 5, summary: 'Fine' }),
      );
    });

    it('lets the call land when the ticket is still where the agent read it', async () => {
      const db = racing(api.db, ticketId, { title: 'Crash' });
      const app = createApp({ db, storage: api.storage, events: api.broadcaster });

      const detail = await clientFor(app, { actor: agent() }).claimTicket('MOB-1');

      expect(detail.ticket.stepId).toBe(step('Write tests'));
    });
  },
);
