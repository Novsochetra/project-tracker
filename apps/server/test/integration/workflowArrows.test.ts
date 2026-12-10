import {
  defaultWorkflow,
  type ErrorBody,
  type ProjectDetail,
  type TicketDetail,
  type Workflow,
} from '@tracker/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { agent, eventTexts, statusOf } from '../helpers/fixtures';
import { DIALECTS, useTestServer } from '../helpers/server';
import { drawWorkflow, stepNamed } from '../helpers/workflow';

// Workflow canvas §3: an agent's claim, submit and review follow the project's arrows.
describe.each(DIALECTS)('workflow arrows (%s)', (dialect) => {
  const api = useTestServer(dialect);
  const worker = () => api.client(agent('Worker'));
  const reviewer = () => api.client(agent('Reviewer'));
  let project: ProjectDetail;

  beforeEach(async () => {
    project = await api.client().createProject({ name: 'Mobile', key: 'MOB' });
  });

  const placeOf = (detail: TicketDetail) => ({
    status: detail.status.name,
    step: detail.ticket.stepId,
  });

  describe('the default graph', () => {
    let workflow: Workflow;
    const stepOf = (name: string) => stepNamed(workflow, name).id;

    beforeEach(async () => {
      workflow = await api.client().getWorkflow('MOB');
    });

    it('takes a ticket from claim to approval, at each arrow’s step', async () => {
      await api.client().createTicket('MOB', { title: 'Crash' });

      expect(placeOf(await worker().claimTicket('MOB-1'))).toEqual({
        status: 'In progress',
        step: stepOf('In progress'),
      });
      expect(placeOf(await worker().submitForReview('MOB-1', { summary: 'Fixed' }))).toEqual({
        status: 'Need review',
        step: stepOf('Need review'),
      });
      const approved = await reviewer().reviewTicket('MOB-1', {
        verdict: 'approved',
        rating: 5,
        summary: 'Good',
      });
      expect(placeOf(approved)).toEqual({ status: 'Reviewed', step: stepOf('Reviewed') });
      expect(eventTexts(approved).slice(-3)).toEqual([
        'picked up the ticket and moved it to In progress',
        'submitted the work and moved it to Need review',
        'approved the work and moved it to Reviewed',
      ]);
    });

    it('sends requested changes back to To do, and claims them again', async () => {
      const inReview = statusOf(project, 'in_review').id;
      await api.client().createTicket('MOB', { title: 'Crash', statusId: inReview });

      const sent = await reviewer().reviewTicket('MOB-1', {
        verdict: 'changes_requested',
        rating: 2,
        summary: 'Add a test',
      });
      expect(placeOf(sent)).toEqual({ status: 'To do', step: stepOf('To do') });
      expect((await worker().claimNext('MOB'))?.ticket.stepId).toBe(stepOf('In progress'));
    });

    it('claims an In progress ticket where it is', async () => {
      const doing = statusOf(project, 'in_progress').id;
      const ticket = await api.client().createTicket('MOB', { title: 'Busy', statusId: doing });

      const detail = await worker().claimTicket('MOB-1');
      expect(detail.ticket).toMatchObject({ statusId: doing, rank: ticket.rank });
      expect(detail.ticket.stepId).toBe(stepOf('In progress'));
      expect(eventTexts(detail).at(-1)).toBe('picked up the ticket');
    });

    it('submits from any status but Done, as before workflows', async () => {
      for (const category of ['todo', 'reviewed'] as const) {
        const statusId = statusOf(project, category).id;
        const { key } = await api.client().createTicket('MOB', { title: category, statusId });

        const detail = await worker().submitForReview(key, { summary: 'Fixed' });
        expect(placeOf(detail), category).toEqual({
          status: 'Need review',
          step: stepOf('Need review'),
        });
      }
    });

    // resolveStatus falls back from Need review to Reviewed, then to In progress itself.
    it('submits in place in a project with no Need review or Reviewed', async () => {
      await api.client().deleteStatus(statusOf(project, 'in_review').id);
      await api.client().deleteStatus(statusOf(project, 'reviewed').id);
      const { statuses } = await api.client().getProject('MOB');
      const { version } = await api.client().getWorkflow('MOB');
      await api.client().saveWorkflow('MOB', { version, ...defaultWorkflow(statuses) });
      const doing = statusOf(project, 'in_progress').id;
      await api.client().createTicket('MOB', { title: 'Busy', statusId: doing });

      const detail = await worker().submitForReview('MOB-1', { summary: 'Fixed' });
      expect(detail.ticket.statusId).toBe(doing);
      expect(eventTexts(detail).at(-1)).toBe('submitted the work');
    });

    it('still refuses a claim of a ticket waiting for review', async () => {
      const inReview = statusOf(project, 'in_review').id;
      await api.client().createTicket('MOB', { title: 'Crash', statusId: inReview });

      const res = await api.post<ErrorBody>('/api/tickets/MOB-1/claim', {}, { actor: agent() });
      expect(res.status).toBe(409);
      expect(res.body.error.message).toMatch(/^MOB-1 is at Need review, which no claim arrow/);
    });
  });

  describe('a graph with two steps in one status', () => {
    let workflow: Workflow;
    const stepOf = (name: string) => stepNamed(workflow, name).id;

    beforeEach(async () => {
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
          ['Write tests', 'submit', 'Implement', 'the tests fail'],
          ['Implement', 'submit', 'Need review', 'the tests pass'],
          ['Implement', 'submit', 'Write tests', 'a test is missing'],
          ['Need review', 'approve', 'Reviewed'],
          ['Need review', 'request_changes', 'Implement'],
        ],
      });
      await api.client().createTicket('MOB', { title: 'Crash' });
    });

    it('claims onto the step the claim arrow leads to', async () => {
      const detail = await worker().claimTicket('MOB-1');

      expect(placeOf(detail)).toEqual({ status: 'In progress', step: stepOf('Write tests') });
      expect(eventTexts(detail).at(-1)).toBe(
        'picked up the ticket and moved it to In progress › Write tests',
      );
      expect(placeOf(await worker().claimTicket('MOB-1', { to: 'Write tests' }))).toEqual({
        status: 'In progress',
        step: stepOf('Write tests'),
      });
    });

    it('submits along the one arrow to the next step of the same status, keeping its place', async () => {
      const claimed = await worker().claimTicket('MOB-1');

      const detail = await worker().submitForReview('MOB-1', { summary: 'Tests written' });
      expect(placeOf(detail)).toEqual({ status: 'In progress', step: stepOf('Implement') });
      expect(detail.ticket.rank).toBe(claimed.ticket.rank);
      expect(detail.activity.slice(-2).map((item) => item.type)).toEqual(['report', 'event']);
      expect(eventTexts(detail).at(-1)).toBe('submitted the work and moved it to Implement');
    });

    it('asks which arrow among several, and takes the one `to` names', async () => {
      await worker().claimTicket('MOB-1');
      await worker().submitForReview('MOB-1', { summary: 'Tests written' });
      const before = await api.client().getTicket('MOB-1');

      const res = await api.post<ErrorBody>(
        '/api/tickets/MOB-1/submit',
        { summary: 'Implemented' },
        { actor: agent() },
      );
      expect(res.status).toBe(409);
      expect(res.body.error).toEqual({
        code: 'conflict',
        message:
          'MOB-1 is at Implement, which 2 submit arrows leave: name the step to go to with to. ' +
          'From there an agent can: submit → Need review (when the tests pass); submit → Write ' +
          'tests (when a test is missing).',
      });
      expect(await api.client().getTicket('MOB-1')).toEqual(before);

      const detail = await worker().submitForReview('MOB-1', {
        summary: 'Implemented',
        to: 'need review',
      });
      expect(placeOf(detail)).toEqual({ status: 'Need review', step: stepOf('Need review') });
    });

    it('refuses a review with no arrow, naming the moves there are', async () => {
      await worker().claimTicket('MOB-1');

      const res = await api.post<ErrorBody>(
        '/api/tickets/MOB-1/review',
        { verdict: 'approved', rating: 5, summary: 'Fine' },
        { actor: agent() },
      );
      expect(res.status).toBe(409);
      expect(res.body.error.message).toBe(
        'MOB-1 is at Write tests, which no approve arrow leaves. From there an agent can: ' +
          'submit → Implement (when the tests fail).',
      );
    });

    it('refuses a claim at a step no claim arrow leaves or leads to', async () => {
      await worker().claimTicket('MOB-1');
      await worker().submitForReview('MOB-1', { summary: 'Tests written' });

      await expect(worker().claimTicket('MOB-1')).rejects.toMatchObject({
        status: 409,
        message: expect.stringMatching(/^MOB-1 is at Implement, which no claim arrow leaves\./),
      });
      expect(await worker().claimNext('MOB')).toBeNull();
    });

    it('reviews along the arrow whatever the step’s status', async () => {
      await worker().claimTicket('MOB-1');
      await worker().submitForReview('MOB-1', { summary: 'Tests written' });
      await worker().submitForReview('MOB-1', { summary: 'Done', to: 'Need review' });

      const detail = await reviewer().reviewTicket('MOB-1', {
        verdict: 'changes_requested',
        rating: 2,
        summary: 'The fix is wrong',
      });
      expect(placeOf(detail)).toEqual({ status: 'In progress', step: stepOf('Implement') });
      expect(eventTexts(detail).at(-1)).toBe(
        'requested changes and moved it to In progress › Implement',
      );
    });

    it('never refuses a person: no arrow means where the call went before workflows', async () => {
      await worker().claimTicket('MOB-1');
      await worker().submitForReview('MOB-1', { summary: 'Tests written' });

      expect(placeOf(await api.client().claimTicket('MOB-1'))).toEqual({
        status: 'In progress',
        step: stepOf('Implement'),
      });
      const submitted = await api.client().submitForReview('MOB-1', { summary: 'Mine' });
      expect(placeOf(submitted)).toEqual({ status: 'Need review', step: null });

      await api.client().createTicket('MOB', { title: 'Todo' });
      await expect(
        api.client().reviewTicket('MOB-2', { verdict: 'approved', rating: 3, summary: 'ok' }),
      ).rejects.toMatchObject({ status: 409, message: 'MOB-2 is not waiting for review.' });
    });

    it('refuses a person’s `to` that names no step, and changes nothing', async () => {
      await worker().claimTicket('MOB-1');
      await worker().submitForReview('MOB-1', { summary: 'Tests written' });
      const before = await api.client().getTicket('MOB-1');

      const res = await api.post<ErrorBody>('/api/tickets/MOB-1/submit', {
        summary: 'Mine',
        to: 'Neeed review',
      });
      expect(res.status).toBe(400);
      expect(res.body.error).toEqual({
        code: 'invalid_input',
        message: 'No step is named Neeed review in MOB.',
      });
      expect(await api.client().getTicket('MOB-1')).toEqual(before);
    });

    it('follows the arrow for a person when there is one', async () => {
      const detail = await api.client().claimTicket('MOB-1');

      expect(placeOf(detail)).toEqual({ status: 'In progress', step: stepOf('Write tests') });
    });
  });

  it('reads a claim with JSON’s Content-Type and no body as one with no `to`', async () => {
    await api.client().createTicket('MOB', { title: 'Crash' });
    const headers = {
      'content-type': 'application/json',
      'x-actor-kind': 'agent',
      'x-actor-name': 'Worker',
    };

    for (const body of [undefined, '', '  ']) {
      const res = await api.app.request('/api/tickets/MOB-1/claim', {
        method: 'POST',
        headers,
        body,
      });
      expect(res.status, JSON.stringify(body)).toBe(200);
    }

    const broken = { method: 'POST', headers, body: '{"to":' };
    expect((await api.app.request('/api/tickets/MOB-1/claim', broken)).status).toBe(400);
  });

  it('bounds `to` like a step’s name', async () => {
    await api.client().createTicket('MOB', { title: 'Crash' });
    const to = 'x'.repeat(61);

    for (const [path, body] of [
      ['claim', { to }],
      ['submit', { summary: 'Done', to }],
      ['review', { verdict: 'approved', rating: 5, summary: 'ok', to }],
    ] as const) {
      const res = await api.post(`/api/tickets/MOB-1/${path}`, body, { actor: agent() });
      expect(res.status, path).toBe(400);
    }
  });
});
