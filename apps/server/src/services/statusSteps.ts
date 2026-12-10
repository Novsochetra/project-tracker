import { randomUUID } from 'node:crypto';
import {
  WORKFLOW_STEPS_MAX,
  defaultWorkflow,
  nextStepPlace,
  uniqueStepName,
} from '@tracker/shared';
import type { Db, StatusRow } from '../db/schema';
import type { WorkflowStepRow } from '../db/workflowTables';
import { conflict } from '../errors';
import {
  bumpWorkflowVersion,
  clearStaleTicketSteps,
  deleteArrowsTouching,
  insertArrowRows,
  insertStepRows,
  listStepRows,
} from '../repositories/workflowSteps';

export async function addDefaultWorkflow(
  db: Db,
  statuses: readonly StatusRow[],
  at: number,
): Promise<void> {
  const projectId = statuses[0]?.projectId;
  if (!projectId) return;

  const { steps, arrows } = defaultWorkflow(statuses);
  await insertStepRows(
    db,
    steps.map((step, position) => ({ ...step, projectId, position, createdAt: at })),
  );
  await insertArrowRows(
    db,
    arrows.map((arrow, position) => ({ ...arrow, projectId, position })),
  );
}

// A status change that changes the graph calls this first. Raising the version takes the project's
// row before any status, step or ticket row, in the order a workflow save takes them, so the two
// never wait on each other on Postgres; and a workflow opened before the change is refused as stale
// instead of saved over it.
export const lockWorkflow = (db: Db, projectId: string): Promise<void> =>
  bumpWorkflowVersion(db, projectId);

// A new status gets a step of its name, with no arrows, after the last step; the step limit keeps
// what an agent reads bounded.
export async function addStatusStep(db: Db, status: StatusRow, at: number): Promise<void> {
  const steps = await listStepRows(db, status.projectId);
  if (steps.length >= WORKFLOW_STEPS_MAX) {
    throw conflict(
      `A workflow can have up to ${WORKFLOW_STEPS_MAX} steps. Remove a step from the workflow before adding a status.`,
    );
  }

  const row: WorkflowStepRow = {
    id: randomUUID(),
    projectId: status.projectId,
    statusId: status.id,
    name: uniqueStepName(steps, status.name),
    instructions: '',
    ...nextStepPlace(steps),
    createdAt: at,
  };
  await insertStepRows(db, [row]);
}

// The status's steps and their arrows went with it (foreign keys); tickets.step_id has none.
export async function afterStatusDeleted(db: Db, projectId: string): Promise<void> {
  await clearStaleTicketSteps(db, projectId);
}

// A Done step has no arrow in or out: only a person moves a ticket to Done or out of it.
export async function afterStatusBecameDone(db: Db, status: StatusRow): Promise<void> {
  const steps = await listStepRows(db, status.projectId);
  await deleteArrowsTouching(
    db,
    steps.filter((step) => step.statusId === status.id).map((step) => step.id),
  );
}
