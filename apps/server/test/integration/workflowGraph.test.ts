import type {
  ErrorBody,
  ProjectDetail,
  StatusCategory,
  Workflow,
  WorkflowInput,
} from '@tracker/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { agent } from '../helpers/fixtures';
import { DIALECTS, useTestServer } from '../helpers/server';
import {
  arrowNames,
  DEFAULT_ARROWS,
  draftOf,
  putTicketAtStep,
  stepIdOfTicket,
} from '../helpers/workflow';

describe.each(DIALECTS)("a project's workflow (%s)", (dialect) => {
  const api = useTestServer(dialect);
  let detail: ProjectDetail;

  beforeEach(async () => {
    detail = await api.client().createProject({ name: 'Mobile', key: 'MOB' });
    api.events.length = 0;
  });

  const statusId = (category: StatusCategory) =>
    detail.statuses.find((status) => status.category === category)!.id;
  const read = () => api.client().getWorkflow('MOB');
  const save = (input: WorkflowInput) =>
    api.put<Workflow | ErrorBody>('/api/projects/MOB/workflow', input);

  // Today's flow with a "Write tests" step in In progress that claims lead to.
  function withTestsStep(workflow: Workflow): WorkflowInput {
    const draft = draftOf(workflow);
    const todo = draft.steps[0]!;
    const tests = {
      id: 'new-tests',
      statusId: statusId('in_progress'),
      name: 'Write tests',
      instructions: 'Write the failing test first.',
      x: 160.4,
      y: 200,
    };
    const claim = {
      id: 'new-claim',
      fromStepId: todo.id,
      toStepId: tests.id,
      action: 'claim' as const,
      condition: 'the ticket is clear',
    };

    return {
      ...draft,
      steps: [...draft.steps, tests],
      arrows: [claim, ...draft.arrows.filter((arrow) => arrow.action !== 'claim')],
    };
  }

  it('starts a new project at version 0 with the default graph', async () => {
    const workflow = await read();

    expect(workflow.version).toBe(0);
    expect(workflow.steps.map((step) => [step.name, step.statusId, step.position])).toEqual(
      detail.statuses.map((status, position) => [status.name, status.id, position]),
    );
    expect(arrowNames(workflow)).toEqual(DEFAULT_ARROWS);
    expect(workflow.steps.every((step) => step.projectId === detail.project.id)).toBe(true);
  });

  it('replaces the whole graph, keeps known ids, gives new ones and raises the version', async () => {
    const before = await read();
    const answer = await save(withTestsStep(before));

    expect(answer.status).toBe(200);
    const saved = answer.body as Workflow;
    expect(saved.version).toBe(1);
    expect(saved.steps.slice(0, 5).map((step) => step.id)).toEqual(
      before.steps.map((step) => step.id),
    );
    const tests = saved.steps[5]!;
    expect(tests).toMatchObject({
      name: 'Write tests',
      instructions: 'Write the failing test first.',
      x: 160,
      y: 200,
      position: 5,
    });
    expect(tests.id).not.toBe('new-tests');
    expect(arrowNames(saved)).toEqual(['To do -claim-> Write tests', ...DEFAULT_ARROWS.slice(1)]);
    expect(saved.arrows[0]?.id).not.toBe('new-claim');
    expect(saved.arrows[0]?.condition).toBe('the ticket is clear');
    expect(saved.arrows.slice(1).map((arrow) => arrow.id)).toEqual(
      before.arrows.slice(1).map((arrow) => arrow.id),
    );
    expect(await read()).toEqual(saved);
    expect(api.events).toEqual([{ type: 'changed', projectId: detail.project.id, ticketId: null }]);
  });

  it('refuses a save from an older version with 409 stale and keeps the saved graph', async () => {
    const before = await read();
    expect((await save(withTestsStep(before))).status).toBe(200);
    const saved = await read();

    const late = await save({
      ...draftOf(before),
      steps: draftOf(before).steps.slice(0, 2),
      arrows: [],
    });
    expect(late.status).toBe(409);
    expect((late.body as ErrorBody).error).toEqual({
      code: 'stale',
      message: 'The workflow changed since you opened it. Open it again to see the changes.',
    });
    expect(await read()).toEqual(saved);
  });

  it('answers 400 with the first problem and saves nothing', async () => {
    const before = await read();
    const draft = draftOf(before);
    const reviewed = draft.steps[3]!;
    const done = draft.steps[4]!;
    const intoDone = {
      id: 'a',
      fromStepId: reviewed.id,
      toStepId: done.id,
      action: 'approve' as const,
      condition: '',
    };

    const answer = await save({ ...draft, arrows: [...draft.arrows, intoDone] });
    expect(answer).toMatchObject({
      status: 400,
      body: {
        error: {
          code: 'invalid_input',
          message: 'No arrow can lead into Done: only a person moves a ticket to Done.',
        },
      },
    });
    const unknown = await save({
      ...draft,
      steps: [...draft.steps, { ...reviewed, id: 'b', name: 'B', statusId: 'nope' }],
    });
    expect((unknown.body as ErrorBody).error.message).toBe(
      "B has a status this project doesn't have: pick one of its statuses.",
    );
    const tooMany = await save({ ...draft, steps: Array.from({ length: 41 }, () => reviewed) });
    expect((tooMany.body as ErrorBody).error.code).toBe('invalid_input');
    expect(await read()).toEqual(before);
  });

  it("never keeps an id that belongs to another project's graph", async () => {
    await api.client().createProject({ name: 'Web', key: 'WEB' });
    const other = await api.client().getWorkflow('WEB');
    const draft = draftOf(await read());
    const stolen = { ...draft.steps[1]!, id: other.steps[1]!.id };
    const arrows = draft.arrows.map((arrow) => ({
      ...arrow,
      id: arrow.action === 'claim' ? other.arrows[0]!.id : arrow.id,
      fromStepId: arrow.fromStepId === draft.steps[1]!.id ? stolen.id : arrow.fromStepId,
      toStepId: arrow.toStepId === draft.steps[1]!.id ? stolen.id : arrow.toStepId,
    }));

    const saved = (
      await save({ ...draft, steps: [draft.steps[0]!, stolen, ...draft.steps.slice(2)], arrows })
    ).body as Workflow;
    expect(saved.steps[1]!.id).not.toBe(other.steps[1]!.id);
    expect(saved.arrows[0]!.id).not.toBe(other.arrows[0]!.id);
    expect(arrowNames(saved)).toEqual(DEFAULT_ARROWS);
    expect(await api.client().getWorkflow('WEB')).toEqual(other);
  });

  it('puts tickets at a removed step, or a step moved to another status, back at their first step', async () => {
    const before = await read();
    const saved = (await save(withTestsStep(before))).body as Workflow;
    const kept = await api.client().createTicket('MOB', { title: 'Kept' });
    const removed = await api.client().createTicket('MOB', { title: 'Removed' });
    const moved = await api.client().createTicket('MOB', { title: 'Moved' });
    await putTicketAtStep(api.db, kept.id, saved.steps[0]!.id);
    await putTicketAtStep(api.db, removed.id, saved.steps[5]!.id);
    await putTicketAtStep(api.db, moved.id, saved.steps[0]!.id);
    await api.db
      .updateTable('tickets')
      .set({ statusId: statusId('in_progress') })
      .where('id', '=', removed.id)
      .execute();

    const draft = draftOf(saved);
    const steps = draft.steps.slice(0, 5);
    const again = await save({ ...draft, steps, arrows: draftOf(before).arrows });
    expect(again.status).toBe(200);
    expect(await stepIdOfTicket(api.db, kept.id)).toBe(saved.steps[0]!.id);
    expect(await stepIdOfTicket(api.db, removed.id)).toBeNull();

    const latest = await read();
    const recolored = draftOf(latest);
    recolored.steps[0] = {
      ...recolored.steps[0]!,
      statusId: statusId('in_progress'),
      name: 'Triage',
    };
    expect((await save({ ...recolored, arrows: [] })).status).toBe(200);
    expect(await stepIdOfTicket(api.db, moved.id)).toBeNull();
    expect((await api.client().getTicket('MOB-1')).ticket.stepId).toBeNull();
  });

  it('answers 404 for a project that is not there', async () => {
    expect((await api.get('/api/projects/NOPE/workflow')).status).toBe(404);
    expect((await api.put('/api/projects/NOPE/workflow', draftOf(await read()))).status).toBe(404);
  });

  it('lets an agent read the workflow', async () => {
    const answer = await api.get<Workflow>('/api/projects/MOB/workflow', { actor: agent() });

    expect(answer.status).toBe(200);
    expect(answer.body).toEqual(await read());
  });

  it('gives tickets their step id', async () => {
    const ticket = await api.client().createTicket('MOB', { title: 'Crash' });
    expect(ticket.stepId).toBeNull();
    await putTicketAtStep(api.db, ticket.id, (await read()).steps[0]!.id);

    const list = await api.client().listTickets('MOB');
    expect(list[0]?.stepId).toBe((await read()).steps[0]!.id);
  });
});
