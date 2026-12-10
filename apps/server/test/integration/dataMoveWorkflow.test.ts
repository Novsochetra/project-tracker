import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { createBroadcaster } from '../../src/events/broadcaster';
import { moveData, openMoveTarget, writeMoveSource, type MoveTarget } from '../helpers/dataMove';
import { clientFor, DIALECTS } from '../helpers/server';

const clientOf = (target: MoveTarget) =>
  clientFor(createApp({ db: target.db, storage: target.storage, events: createBroadcaster() }));

// A workflow is project data, so the move copies its steps, its arrows and where each ticket is.
describe.each(DIALECTS)('moving a tracker with a workflow into %s', (dialect) => {
  it('copies the steps, the arrows, the version and the step each ticket is at', async () => {
    const source = await writeMoveSource('0041_workflow');
    const target = await openMoveTarget(dialect, null);
    const { ok, lines } = await moveData(source, target);

    expect(ok).toBe(true);
    expect(lines).toEqual(expect.arrayContaining(['  workflow_steps   2', '  workflow_arrows  1']));
    const client = clientOf(target);
    const workflow = await client.getWorkflow('MOB');
    expect(workflow.version).toBe(3);
    expect(workflow.steps.map((step) => [step.id, step.name, step.instructions, step.y])).toEqual([
      ['w-triage', 'Triage', 'Read it first.', 0],
      ['w-fix', 'Fix', '', 40],
    ]);
    expect(workflow.arrows).toEqual([
      expect.objectContaining({ id: 'wa-claim', action: 'claim', condition: 'it is clear' }),
    ]);
    expect((await client.getTicket('MOB-1')).ticket.stepId).toBe('w-fix');
    expect((await client.getTicket('MOB-3')).ticket.stepId).toBeNull();
  });

  it("gives an older tracker's project the default graph as it moves", async () => {
    const source = await writeMoveSource();
    const target = await openMoveTarget(dialect, null);

    expect((await moveData(source, target)).ok).toBe(true);
    const workflow = await clientOf(target).getWorkflow('MOB');
    expect(workflow.steps.map((step) => [step.id, step.statusId, step.name])).toEqual([
      ['step-s-todo', 's-todo', 'To do'],
      ['step-s-done', 's-done', 'Done'],
    ]);
    // With no In progress or Need review status, claim and submit leave a ticket at To do.
    expect(workflow.arrows.map((arrow) => [arrow.id, arrow.fromStepId, arrow.toStepId])).toEqual([
      ['step-s-todo-claim', 'step-s-todo', 'step-s-todo'],
      ['step-s-todo-submit', 'step-s-todo', 'step-s-todo'],
    ]);
  });
});
