import { describe, expect, it, vi } from 'vitest';
import { getWorkflow } from '../../src/tools/getWorkflow';
import { listTickets } from '../../src/tools/listTickets';
import { fakeClient, returns } from '../fakeClient';
import { detail, statuses, ticket } from '../fixtures';
import { testsFirstGraph } from '../workflowFixtures';
import { run } from './run';

const projectDetail = () => ({ project: detail().project, statuses: statuses(), labels: [] });

describe('get_workflow', () => {
  it('prints the whole graph and returns it as data', async () => {
    const graph = testsFirstGraph();
    const getWorkflowApi = vi.fn(returns(graph));
    const client = fakeClient({
      getWorkflow: getWorkflowApi,
      getProject: returns(projectDetail()),
    });
    const reply = await run(getWorkflow, client, { project: ' mob ' });
    expect(getWorkflowApi).toHaveBeenCalledWith('MOB');
    expect(reply.data).toBe(graph);
    expect(reply.text).toContain(
      '## Step: Design review\nStatus: Need review (in_review)\nCheck the screens against the design.\n' +
        'Moves from here:\n- review_ticket with verdict approved → Reviewed',
    );
  });

  it('says what a tracker older than workflows does', async () => {
    const reply = await run(getWorkflow, fakeClient({ getProject: returns(projectDetail()) }), {
      project: 'MOB',
    });
    expect(reply).toEqual({
      text:
        'This tracker is older than workflows: tickets go To do → In progress → Need review → ' +
        'Reviewed → Done, with claim_ticket, submit_for_review and review_ticket.',
      data: null,
    });
  });
});

describe('list_tickets reviewable', () => {
  const listed = [
    ticket({ key: 'MOB-1', statusId: 's2', stepId: 'step-tests' }),
    ticket({ key: 'MOB-2', statusId: 's3', stepId: 'step-design', title: 'Redo the profile' }),
  ];

  it('lists the tickets whose step a review arrow leaves, reading the workflow once', async () => {
    const getWorkflowApi = vi.fn(returns(testsFirstGraph()));
    const listTicketsApi = vi.fn(returns(listed));
    const client = fakeClient({
      getProject: returns(projectDetail()),
      listTickets: listTicketsApi,
      getWorkflow: getWorkflowApi,
    });
    const reply = await run(listTickets, client, { project: 'MOB', reviewable: true });
    expect(reply.text).toBe('MOB-2 · Need review · High · Redo the profile');
    expect(getWorkflowApi).toHaveBeenCalledTimes(1);
    expect(listTicketsApi).toHaveBeenCalledWith('MOB', {
      status: undefined,
      category: undefined,
      label: undefined,
      q: undefined,
    });
  });

  it('reads no workflow without it', async () => {
    const getWorkflowApi = vi.fn();
    const client = fakeClient({
      getProject: returns(projectDetail()),
      listTickets: returns(listed),
      getWorkflow: getWorkflowApi,
    });
    const reply = await run(listTickets, client, { project: 'MOB' });
    expect(reply.text.split('\n')).toHaveLength(2);
    expect(getWorkflowApi).not.toHaveBeenCalled();
  });

  it('lists the in_review tickets from a tracker older than workflows', async () => {
    const client = fakeClient({
      getProject: returns(projectDetail()),
      listTickets: returns(listed),
    });
    const reply = await run(listTickets, client, { project: 'MOB', reviewable: true });
    expect(reply.text).toBe('MOB-2 · Need review · High · Redo the profile');
  });
});
