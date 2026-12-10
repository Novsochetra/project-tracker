import type { Workflow, WorkflowInput } from '@tracker/shared';
import type { Db } from '../../src/db/schema';

// The graph as the app sends it back to be saved.
export const draftOf = (workflow: Workflow): WorkflowInput => ({
  version: workflow.version,
  steps: workflow.steps.map(({ id, statusId, name, instructions, x, y }) => ({
    id,
    statusId,
    name,
    instructions,
    x,
    y,
  })),
  arrows: workflow.arrows.map(({ id, fromStepId, toStepId, action, condition }) => ({
    id,
    fromStepId,
    toStepId,
    action,
    condition,
  })),
});

// "To do -claim-> In progress", by step name, for reading a graph in a test.
export function arrowNames(workflow: Workflow): string[] {
  const name = (id: string) => workflow.steps.find((step) => step.id === id)?.name ?? id;

  return workflow.arrows.map(
    (arrow) => `${name(arrow.fromStepId)} -${arrow.action}-> ${name(arrow.toStepId)}`,
  );
}

// What claim, submit and review do without a drawn graph (shared defaultWorkflow).
export const DEFAULT_ARROWS = [
  'To do -claim-> In progress',
  'To do -submit-> Need review',
  'In progress -submit-> Need review',
  'Need review -submit-> Need review',
  'Need review -approve-> Reviewed',
  'Need review -request_changes-> To do',
  'Reviewed -submit-> Need review',
];

// No route puts a ticket at a step yet, so a test does it in the database.
export async function putTicketAtStep(db: Db, ticketId: string, stepId: string): Promise<void> {
  await db.updateTable('tickets').set({ stepId }).where('id', '=', ticketId).execute();
}

export async function stepIdOfTicket(db: Db, ticketId: string): Promise<string | null> {
  const row = await db
    .selectFrom('tickets')
    .select('stepId')
    .where('id', '=', ticketId)
    .executeTakeFirstOrThrow();

  return row.stepId;
}
