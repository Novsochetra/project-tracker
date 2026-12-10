import { describe, expect, it, vi } from 'vitest';
import { callTool } from '../../src/tools/call';
import { claimNextTicket } from '../../src/tools/claimNextTicket';
import { claimTicket } from '../../src/tools/claimTicket';
import { getTicket } from '../../src/tools/getTicket';
import { reviewTicket } from '../../src/tools/reviewTicket';
import { submitForReview } from '../../src/tools/submitForReview';
import { fakeClient, rejectWith, returns } from '../fakeClient';
import { detail, statusAt, ticket } from '../fixtures';
import { defaultGraph, testsFirstGraph } from '../workflowFixtures';
import { run } from './run';

const atWriteTests = () =>
  detail({
    ticket: ticket({ statusId: 's2', stepId: 'step-tests' }),
    status: statusAt(1),
    project: { ...detail().project, instructions: 'Run npm test.' },
  });

const STEP_BLOCK = [
  '## Project instructions',
  'Run npm test.',
  '',
  '## Step: Write tests',
  'Write the failing tests first, then make them pass.',
  'Moves from here:',
  '- submit_for_review with to: "Need review" → Need review (when the tests pass)',
  '- submit_for_review with to: "Design review" → Design review (when the screens changed)',
  '',
  '## Description',
].join('\n');

describe('the Step block', () => {
  it("get_ticket prints the ticket's step after the instructions", async () => {
    const getWorkflow = vi.fn(returns(testsFirstGraph()));
    const client = fakeClient({ getTicket: returns(atWriteTests()), getWorkflow });
    const reply = await run(getTicket, client, { ticket: 'MOB-3' });
    expect(getWorkflow).toHaveBeenCalledWith('MOB');
    expect(reply.text).toContain(STEP_BLOCK);
  });

  it('claim_ticket and claim_next_ticket print it for the step the claim reached', async () => {
    const client = fakeClient({
      claimTicket: returns(atWriteTests()),
      claimNext: returns(atWriteTests()),
      getWorkflow: returns(testsFirstGraph()),
    });
    const claimed = await run(claimTicket, client, { ticket: 'MOB-3' });
    expect(claimed.text).toContain(STEP_BLOCK);
    const next = await run(claimNextTicket, client, { project: 'MOB' });
    expect(next.text).toContain(STEP_BLOCK);
  });

  it('prints the default flow as moves from a step', async () => {
    const client = fakeClient({
      getTicket: returns(detail()),
      getWorkflow: returns(defaultGraph()),
    });
    const reply = await run(getTicket, client, { ticket: 'MOB-3' });
    expect(reply.text).toContain(
      '## Step: To do\nMoves from here:\n- claim_ticket → In progress\n' +
        '- submit_for_review → Need review\n\n## Description',
    );
  });

  it('prints an arrow back to its own step as staying there', async () => {
    const client = fakeClient({
      getTicket: returns(detail({ ticket: ticket({ statusId: 's3' }), status: statusAt(2) })),
      getWorkflow: returns(defaultGraph()),
    });
    const reply = await run(getTicket, client, { ticket: 'MOB-3' });
    expect(reply.text).toContain(
      '## Step: Need review\nMoves from here:\n- submit_for_review → stays at Need review\n' +
        '- review_ticket with verdict approved → Reviewed\n' +
        '- review_ticket with verdict changes_requested → To do\n\n## Description',
    );
  });

  it('is left out by a tracker older than workflows, and the rest reads as before', async () => {
    const withWorkflow = await run(
      getTicket,
      fakeClient({ getTicket: returns(atWriteTests()), getWorkflow: returns(testsFirstGraph()) }),
      { ticket: 'MOB-3' },
    );
    const older = await run(getTicket, fakeClient({ getTicket: returns(atWriteTests()) }), {
      ticket: 'MOB-3',
    });
    expect(older.text).not.toContain('## Step:');
    expect(older.text).toContain('## Project instructions\nRun npm test.\n\n## Description');
    expect(withWorkflow.text.replace(/\n\n## Step: [^#]*/, '\n\n')).toBe(older.text);
  });

  it('fails the read when the tracker fails to send the workflow for another reason', async () => {
    const client = fakeClient({
      getTicket: returns(atWriteTests()),
      getWorkflow: rejectWith(500, 'internal', 'The tracker failed.'),
    });
    await expect(run(getTicket, client, { ticket: 'MOB-3' })).rejects.toThrow(
      'The tracker failed.',
    );
  });
});

describe('to: the step to go to', () => {
  it('claim_ticket sends it, and sends no body without it', async () => {
    const claimTicketApi = vi.fn(returns(atWriteTests()));
    const client = fakeClient({ claimTicket: claimTicketApi });
    await run(claimTicket, client, { ticket: 'MOB-3', to: ' Write tests ' });
    await run(claimTicket, client, { ticket: 'MOB-3' });
    expect(claimTicketApi.mock.calls).toEqual([['MOB-3', { to: 'Write tests' }], ['MOB-3']]);
  });

  it('submit_for_review sends it with the report', async () => {
    const submitForReviewApi = vi.fn(returns(detail({ status: statusAt(2) })));
    await run(submitForReview, fakeClient({ submitForReview: submitForReviewApi }), {
      ticket: 'MOB-3',
      summary: 'Changed the screens.',
      to: 'design review',
    });
    expect(submitForReviewApi).toHaveBeenCalledWith('MOB-3', {
      summary: 'Changed the screens.',
      to: 'design review',
    });
  });

  it('review_ticket sends it with the review', async () => {
    const reviewTicketApi = vi.fn(returns(detail()));
    await run(reviewTicket, fakeClient({ reviewTicket: reviewTicketApi }), {
      ticket: 'MOB-3',
      verdict: 'changes_requested',
      rating: 2,
      summary: 'Add tests.',
      to: 'To do',
    });
    expect(reviewTicketApi).toHaveBeenCalledWith('MOB-3', {
      verdict: 'changes_requested',
      rating: 2,
      summary: 'Add tests.',
      to: 'To do',
    });
  });

  it('passes on the refusal that lists the moves the ticket has, unchanged', async () => {
    const refusal =
      'MOB-3 is at Write tests, which 2 submit arrows leave: name the step to go to with to. From there ' +
      'an agent can: submit → Need review (when the tests pass); submit → Design review (when the screens changed).';
    const client = fakeClient({ submitForReview: rejectWith(409, 'conflict', refusal) });
    const input = submitForReview.input.parse({ ticket: 'MOB-3', summary: 'Done.' });
    expect(await callTool(submitForReview, client, input)).toEqual({
      content: [{ type: 'text', text: refusal }],
      isError: true,
    });
  });
});
