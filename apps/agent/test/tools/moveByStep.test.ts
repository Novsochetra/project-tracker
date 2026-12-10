import { describe, expect, it, vi } from 'vitest';
import { moveTicket } from '../../src/tools/moveTicket';
import { fakeClient, returns } from '../fakeClient';
import { detail, statusAt, ticket } from '../fixtures';
import { testsFirstGraph } from '../workflowFixtures';
import { run } from './run';

const inReview = () =>
  detail({ ticket: ticket({ statusId: 's3', stepId: null }), status: statusAt(2) });

describe('move_ticket to a step', () => {
  it('finds the step by name in any case and sends it with its status', async () => {
    const updateTicketApi = vi.fn(returns(ticket({ statusId: 's3', stepId: 'step-design' })));
    const getWorkflowApi = vi.fn(returns(testsFirstGraph()));
    const client = fakeClient({
      getTicket: returns(detail()),
      getWorkflow: getWorkflowApi,
      updateTicket: updateTicketApi,
    });
    const reply = await run(moveTicket, client, { ticket: 'MOB-3', step: ' DESIGN review ' });
    expect(getWorkflowApi).toHaveBeenCalledWith('MOB');
    expect(updateTicketApi.mock.calls).toEqual([
      ['MOB-3', { statusId: 's3', stepId: 'step-design', reopen: undefined }],
    ]);
    expect(reply.text).toBe('Moved MOB-3 to Design review (Need review).');
  });

  it("takes a status's name as its first step", async () => {
    const updateTicketApi = vi.fn(returns(ticket({ statusId: 's2' })));
    const client = fakeClient({
      getTicket: returns(detail()),
      getWorkflow: returns(testsFirstGraph()),
      updateTicket: updateTicketApi,
    });
    const reply = await run(moveTicket, client, { ticket: 'MOB-3', step: 'In progress' });
    expect(updateTicketApi).toHaveBeenCalledWith('MOB-3', { statusId: 's2', stepId: 'step-tests' });
    expect(reply.text).toBe('Moved MOB-3 to Write tests (In progress).');
  });

  it('moves between two steps of one status, and not to the step the ticket is at', async () => {
    const updateTicketApi = vi.fn(returns(ticket({ statusId: 's3', stepId: 'step-design' })));
    const client = fakeClient({
      getTicket: returns(inReview()),
      getWorkflow: returns(testsFirstGraph()),
      updateTicket: updateTicketApi,
    });
    const there = await run(moveTicket, client, { ticket: 'MOB-3', step: 'Need review' });
    expect(there.text).toBe('MOB-3 is already in Need review.');
    expect(updateTicketApi).not.toHaveBeenCalled();
    const moved = await run(moveTicket, client, { ticket: 'MOB-3', step: 'Design review' });
    expect(moved.text).toBe('Moved MOB-3 to Design review (Need review).');
  });

  it('never moves a ticket to a step of a Done status', async () => {
    const updateTicketApi = vi.fn();
    const client = fakeClient({
      getTicket: returns(inReview()),
      getWorkflow: returns(testsFirstGraph()),
      updateTicket: updateTicketApi,
    });
    await expect(
      run(moveTicket, client, { ticket: 'MOB-3', step: 'done', reopen: true }),
    ).rejects.toThrow(
      'Only a person can move a ticket to Done. To finish a review, use review_ticket.',
    );
    expect(updateTicketApi).not.toHaveBeenCalled();
  });

  it('refuses a step and a status that disagree, before anything is sent', async () => {
    const updateTicketApi = vi.fn();
    const client = fakeClient({
      getTicket: returns(detail()),
      getWorkflow: returns(testsFirstGraph()),
      updateTicket: updateTicketApi,
    });
    await expect(
      run(moveTicket, client, { ticket: 'MOB-3', status: 'To do', step: 'Write tests' }),
    ).rejects.toThrow('The step "Write tests" is in In progress, not To do. Pass the step alone.');
    expect(updateTicketApi).not.toHaveBeenCalled();
  });

  it('moves by a status name given as a step on a tracker older than workflows', async () => {
    const updateTicketApi = vi.fn(returns(ticket({ statusId: 's2' })));
    const client = fakeClient({ getTicket: returns(detail()), updateTicket: updateTicketApi });
    const reply = await run(moveTicket, client, { ticket: 'MOB-3', step: 'in progress' });
    expect(updateTicketApi).toHaveBeenCalledWith('MOB-3', { statusId: 's2' });
    expect(reply.text).toBe('Moved MOB-3 to In progress.');
  });

  it('needs a status or a step', () => {
    const result = moveTicket.input.safeParse({ ticket: 'MOB-3' });
    expect(result.error?.issues[0]?.message).toBe('Pass a status or a step to move the ticket to.');
  });

  it('says to move only when the person asks or the step says so', () => {
    expect(moveTicket.description).toContain(
      "Move a ticket only when the person asks you to or the Step block's instructions say so",
    );
  });
});
