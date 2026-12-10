import type { ProjectDetail, TicketMoves, TicketPlaceInput, Workflow } from '@tracker/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { eventTexts, statusOf } from '../helpers/fixtures';
import { DIALECTS, useTestServer } from '../helpers/server';
import { draftOf, drawWorkflow, stepIdOfTicket, stepNamed } from '../helpers/workflow';

// Workflow canvas review: a move to Done remembered only the ticket's status and rank, so Undo put
// a ticket that was at Implement, the second step of In progress, back at Write tests, the first.
describe.each(DIALECTS)('regression: an undo of a move to Done keeps the step (%s)', (dialect) => {
  const api = useTestServer(dialect);
  let project: ProjectDetail;
  let workflow: Workflow;

  const inProgress = () => statusOf(project, 'in_progress').id;

  const undoOf = (moves: TicketMoves): TicketPlaceInput[] =>
    moves.moved.map(({ key, from }) => ({ key, ...from }));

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
      },
      arrows: [['Write tests', 'submit', 'Implement']],
    });
    const implement = stepNamed(workflow, 'Implement').id;
    await api.client().createTicket('MOB', { title: 'Crash' });
    await api.client().moveTicket('MOB-1', { statusId: inProgress(), stepId: implement });
  });

  it('puts a ticket moved to Done from the second step of In progress back at that step', async () => {
    const { id } = await api.client().getTicket('MOB-1');
    const implement = stepNamed(workflow, 'Implement').id;

    const moves = await api.client().moveToDone(['MOB-1']);

    expect(moves.moved[0]?.from).toMatchObject({ statusId: inProgress(), stepId: implement });
    expect(await stepIdOfTicket(api.db, id)).toBeNull();

    const back = await api.client().undoMoveToDone(undoOf(moves));

    expect(back.moved.map(({ key }) => key)).toEqual(['MOB-1']);
    const ticket = await api.client().getTicket('MOB-1');
    expect(ticket.status.id).toBe(inProgress());
    expect(await stepIdOfTicket(api.db, id)).toBe(implement);
    expect(eventTexts(ticket).at(-1)).toBe('changed status to In progress › Implement');
  });

  it('puts it at the first step when its step was deleted since the move', async () => {
    const { id } = await api.client().getTicket('MOB-1');
    const moves = await api.client().moveToDone(['MOB-1']);
    const saved = await api.client().getWorkflow('MOB');
    const draft = draftOf(saved);
    const implement = stepNamed(saved, 'Implement').id;
    await api.client().saveWorkflow('MOB', {
      ...draft,
      steps: draft.steps.filter((step) => step.id !== implement),
      arrows: [],
    });

    await api.client().undoMoveToDone(undoOf(moves));

    expect((await api.client().getTicket('MOB-1')).status.id).toBe(inProgress());
    expect(await stepIdOfTicket(api.db, id)).toBeNull();
  });

  it('puts it at the first step when the step named belongs to another status', async () => {
    const { id } = await api.client().getTicket('MOB-1');

    const moves = await api.client().moveToDone(['MOB-1']);
    const stepId = stepNamed(workflow, 'Need review').id;

    await api.client().undoMoveToDone(undoOf(moves).map((place) => ({ ...place, stepId })));

    expect((await api.client().getTicket('MOB-1')).status.id).toBe(inProgress());
    expect(await stepIdOfTicket(api.db, id)).toBeNull();
  });

  it('puts it at the first step for an app that sends no step', async () => {
    const { id } = await api.client().getTicket('MOB-1');
    const moves = await api.client().moveToDone(['MOB-1']);
    const withoutStep = undoOf(moves).map(({ key, statusId, rank }) => ({ key, statusId, rank }));

    await api.client().undoMoveToDone(withoutStep);

    expect(await stepIdOfTicket(api.db, id)).toBeNull();
  });
});
