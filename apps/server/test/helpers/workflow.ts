import type { TrackerClient } from '@tracker/client';
import type { Workflow, WorkflowAction, WorkflowInput, WorkflowStep } from '@tracker/shared';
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

export interface GraphSketch {
  // Step name → the name of its status.
  steps: Record<string, string>;
  // [from step, action, to step, condition]
  arrows: [string, WorkflowAction, string, string?][];
}

// Saves a graph drawn by step names over the project's statuses, as a person would on the canvas.
export async function drawWorkflow(
  client: TrackerClient,
  projectKey: string,
  sketch: GraphSketch,
): Promise<Workflow> {
  const { statuses } = await client.getProject(projectKey);
  const statusId = (name: string) => statuses.find((status) => status.name === name)!.id;
  const { version } = await client.getWorkflow(projectKey);
  const steps = Object.entries(sketch.steps).map(([name, status], index) => ({
    id: `draft-${index}`,
    statusId: statusId(status),
    name,
    instructions: '',
    x: index * 100,
    y: 0,
  }));
  const idOf = (name: string) => steps.find((step) => step.name === name)!.id;
  const arrows = sketch.arrows.map(([from, action, to, condition = ''], index) => ({
    id: `draft-arrow-${index}`,
    fromStepId: idOf(from),
    toStepId: idOf(to),
    action,
    condition,
  }));

  return client.saveWorkflow(projectKey, { version, steps, arrows });
}

export const stepNamed = (workflow: Workflow, name: string): WorkflowStep =>
  workflow.steps.find((step) => step.name === name)!;

// No route put a ticket at a step before moves took a stepId, so a test may do it in the database.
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
