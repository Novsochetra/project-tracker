import {
  PROJECT_TEMPLATE_NAMES,
  PROJECT_TEMPLATES,
  WORKFLOW_STEP_SPACING,
  WORKFLOW_STEPS_MAX,
  type ErrorBody,
  type ProjectDetail,
  type StatusCategory,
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

// Statuses and steps stay in step: a status brings its step, takes its steps when it goes, and a
// ticket that changes status lands at the new status's first step.
describe.each(DIALECTS)('statuses and workflow steps (%s)', (dialect) => {
  const api = useTestServer(dialect);
  let detail: ProjectDetail;

  beforeEach(async () => {
    detail = await api.client().createProject({ name: 'Mobile', key: 'MOB' });
  });

  const statusId = (category: StatusCategory) =>
    detail.statuses.find((status) => status.category === category)!.id;
  const read = () => api.client().getWorkflow('MOB');

  it('gives a project made from any template the default graph of its statuses', async () => {
    for (const [index, template] of PROJECT_TEMPLATE_NAMES.entries()) {
      const key = `T${index}`;
      await api.client().createProject({ name: `Template ${index}`, key, template });
      const workflow = await api.client().getWorkflow(key);
      const names = PROJECT_TEMPLATES[template].statuses.map((status) => status.name);
      const [todo, doing, review, reviewed] = names;

      expect(workflow.steps.map((step) => step.name)).toEqual(names);
      expect(arrowNames(workflow)).toEqual([
        `${todo} -claim-> ${doing}`,
        `${todo} -submit-> ${review}`,
        `${doing} -submit-> ${review}`,
        `${review} -submit-> ${review}`,
        `${review} -approve-> ${reviewed}`,
        `${review} -request_changes-> ${todo}`,
        `${reviewed} -submit-> ${review}`,
      ]);
    }
  });

  it('adds a step named after a new status, with no arrows, after the last step', async () => {
    const before = await read();
    const last = before.steps.at(-1)!;
    const status = await api.client().createStatus('MOB', { name: 'Blocked', category: 'todo' });
    const workflow = await read();

    expect(workflow.version).toBe(before.version + 1);
    expect(workflow.steps.at(-1)).toMatchObject({
      statusId: status.id,
      name: 'Blocked',
      instructions: '',
      x: last.x + WORKFLOW_STEP_SPACING,
      y: last.y,
      position: last.position + 1,
    });
    expect(workflow.arrows).toEqual(before.arrows);
  });

  it('refuses a new status once the workflow has as many steps as it can hold', async () => {
    for (let index = detail.statuses.length; index < WORKFLOW_STEPS_MAX; index += 1) {
      await api.client().createStatus('MOB', { name: `Status ${index}`, category: 'todo' });
    }

    const before = await read();
    const refused = await api.post<ErrorBody>('/api/projects/MOB/statuses', {
      name: 'One too many',
      category: 'todo',
    });
    expect(refused).toEqual({
      status: 409,
      headers: expect.anything(),
      body: {
        error: {
          code: 'conflict',
          message:
            'A workflow can have up to 40 steps. Remove a step from the workflow before adding a status.',
        },
      },
    });
    expect((await api.client().getProject('MOB')).statuses).toHaveLength(WORKFLOW_STEPS_MAX);
    expect(await read()).toEqual(before);
  });

  it("numbers a new status's step when another step has its name", async () => {
    const draft = draftOf(await read());
    draft.steps[1] = { ...draft.steps[1]!, name: 'QA' };
    expect((await api.put('/api/projects/MOB/workflow', draft)).status).toBe(200);

    await api.client().createStatus('MOB', { name: 'qa', category: 'in_review' });
    expect((await read()).steps.at(-1)?.name).toBe('qa 2');
  });

  it('refuses a workflow opened before a status was added, so the new step is not lost', async () => {
    const opened = await read();
    await api.client().createStatus('MOB', { name: 'Blocked', category: 'todo' });

    const late = await api.put<ErrorBody>('/api/projects/MOB/workflow', draftOf(opened));
    expect(late.status).toBe(409);
    expect((await read()).steps.map((step) => step.name)).toContain('Blocked');
  });

  it("removes a deleted status's steps and their arrows, and moves its tickets to a first step", async () => {
    const ticket = await api.client().createTicket('MOB', { title: 'Crash' });
    const before = await read();
    await putTicketAtStep(api.db, ticket.id, before.steps[0]!.id);

    await api.client().deleteStatus(statusId('todo'), statusId('in_progress'));
    const workflow = await read();
    expect(workflow.version).toBe(before.version + 1);
    expect(workflow.steps.map((step) => step.name)).toEqual([
      'In progress',
      'Need review',
      'Reviewed',
      'Done',
    ]);
    expect(arrowNames(workflow)).toEqual([2, 3, 4, 6].map((index) => DEFAULT_ARROWS[index]));
    const moved = (await api.client().getTicket('MOB-1')).ticket;
    expect(moved).toMatchObject({ statusId: statusId('in_progress'), stepId: null });
  });

  it('drops the arrows of a status that becomes Done, so the graph stays one that can be saved', async () => {
    const before = await read();
    await api.client().updateStatus(statusId('reviewed'), { category: 'done' });
    const workflow = await read();

    expect(workflow.version).toBe(before.version + 1);
    expect(arrowNames(workflow)).toEqual([0, 1, 2, 3, 5].map((index) => DEFAULT_ARROWS[index]));
    expect((await api.put('/api/projects/MOB/workflow', draftOf(workflow))).status).toBe(200);
  });

  it("leaves a renamed status's steps and the version as they are", async () => {
    const before = await read();
    await api.client().updateStatus(statusId('todo'), { name: 'Backlog' });

    expect(await read()).toEqual(before);
  });

  it("puts a ticket at its new status's first step when a person or an agent moves it", async () => {
    const ticket = await api.client().createTicket('MOB', { title: 'Crash' });
    const steps = (await read()).steps;
    const atStep = async () => {
      await putTicketAtStep(api.db, ticket.id, steps[0]!.id);
      await api.db
        .updateTable('tickets')
        .set({ statusId: statusId('todo') })
        .where('id', '=', ticket.id)
        .execute();
    };

    await atStep();
    await api.client().updateTicket('MOB-1', { statusId: statusId('in_progress') });
    expect(await stepIdOfTicket(api.db, ticket.id)).toBeNull();

    await atStep();
    await api.client().moveTicket('MOB-1', { statusId: statusId('done') });
    expect(await stepIdOfTicket(api.db, ticket.id)).toBeNull();

    await atStep();
    // A claim names the step its arrow leads to.
    await api.client(agent()).claimTicket('MOB-1');
    const doing = steps.find((step) => step.statusId === statusId('in_progress'));
    expect(await stepIdOfTicket(api.db, ticket.id)).toBe(doing?.id);
  });

  it('keeps the step when a write leaves the status as it is', async () => {
    const ticket = await api.client().createTicket('MOB', { title: 'Crash' });
    const stepId = (await read()).steps[0]!.id;
    await putTicketAtStep(api.db, ticket.id, stepId);

    await api
      .client()
      .updateTicket('MOB-1', { title: 'Crash on launch', statusId: statusId('todo') });
    expect(await stepIdOfTicket(api.db, ticket.id)).toBe(stepId);
  });

  it('deletes the graph with its project', async () => {
    await api.client().deleteProject('MOB');

    expect(await api.db.selectFrom('workflowSteps').selectAll().execute()).toEqual([]);
    expect(await api.db.selectFrom('workflowArrows').selectAll().execute()).toEqual([]);
  });
});
