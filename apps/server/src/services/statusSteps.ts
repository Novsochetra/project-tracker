import { randomUUID } from 'node:crypto';
import { defaultWorkflow, nextStepPlace, uniqueStepName } from '@tracker/shared';
import type { Db, StatusRow } from '../db/schema';
import type { WorkflowStepRow } from '../db/workflowTables';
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

// A new status gets a step of its name, with no arrows, after the last step. Every change to the
// graph raises the workflow version, so a save of the graph as it was before is refused as stale
// instead of dropping the new step.
export async function addStatusStep(db: Db, status: StatusRow, at: number): Promise<void> {
  const steps = await listStepRows(db, status.projectId);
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
  await bumpWorkflowVersion(db, status.projectId);
}

// The status's steps and their arrows went with it (foreign keys); tickets.step_id has none.
export async function afterStatusDeleted(db: Db, projectId: string): Promise<void> {
  await clearStaleTicketSteps(db, projectId);
  await bumpWorkflowVersion(db, projectId);
}

// A Done step has no arrow in or out: only a person moves a ticket to Done or out of it.
export async function afterStatusBecameDone(db: Db, status: StatusRow): Promise<void> {
  const steps = await listStepRows(db, status.projectId);
  const own = steps.filter((step) => step.statusId === status.id).map((step) => step.id);
  if ((await deleteArrowsTouching(db, own)) > 0) await bumpWorkflowVersion(db, status.projectId);
}
