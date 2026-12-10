import type { Db } from '../db/schema';
import type { WorkflowArrowRow, WorkflowStepRow } from '../db/workflowTables';

// SQL orders numbers only (architecture §2), with the id as the tie-break.
export const listStepRows = (db: Db, projectId: string): Promise<WorkflowStepRow[]> =>
  db
    .selectFrom('workflowSteps')
    .selectAll()
    .where('projectId', '=', projectId)
    .orderBy('position')
    .orderBy('id')
    .execute();

export const listArrowRows = (db: Db, projectId: string): Promise<WorkflowArrowRow[]> =>
  db
    .selectFrom('workflowArrows')
    .selectAll()
    .where('projectId', '=', projectId)
    .orderBy('position')
    .orderBy('id')
    .execute();

export async function insertStepRows(db: Db, rows: readonly WorkflowStepRow[]): Promise<void> {
  if (rows.length > 0) {
    await db
      .insertInto('workflowSteps')
      .values([...rows])
      .execute();
  }
}

export async function insertArrowRows(db: Db, rows: readonly WorkflowArrowRow[]): Promise<void> {
  if (rows.length > 0) {
    await db
      .insertInto('workflowArrows')
      .values([...rows])
      .execute();
  }
}

export async function updateStepRow(
  db: Db,
  id: string,
  changes: Partial<Omit<WorkflowStepRow, 'id' | 'projectId' | 'createdAt'>>,
): Promise<void> {
  await db.updateTable('workflowSteps').set(changes).where('id', '=', id).execute();
}

export async function deleteStepRows(db: Db, ids: readonly string[]): Promise<void> {
  if (ids.length > 0) await db.deleteFrom('workflowSteps').where('id', 'in', ids).execute();
}

export async function deleteProjectArrows(db: Db, projectId: string): Promise<void> {
  await db.deleteFrom('workflowArrows').where('projectId', '=', projectId).execute();
}

// A Done step has no arrow in or out (validateWorkflow), so a status that becomes Done loses its
// steps' arrows.
export async function deleteArrowsTouching(db: Db, stepIds: readonly string[]): Promise<number> {
  if (stepIds.length === 0) return 0;

  const result = await db
    .deleteFrom('workflowArrows')
    .where((eb) => eb.or([eb('fromStepId', 'in', stepIds), eb('toStepId', 'in', stepIds)]))
    .executeTakeFirst();

  return Number(result.numDeletedRows);
}

// tickets.step_id has no foreign key (0041), so a ticket whose step is gone, or now belongs to
// another status, is put back at its status's first step here.
export async function clearStaleTicketSteps(db: Db, projectId: string): Promise<void> {
  await db
    .updateTable('tickets')
    .set({ stepId: null })
    .where('projectId', '=', projectId)
    .where('stepId', 'is not', null)
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('workflowSteps')
            .select('workflowSteps.id')
            .whereRef('workflowSteps.id', '=', 'tickets.stepId')
            .whereRef('workflowSteps.statusId', '=', 'tickets.statusId'),
        ),
      ),
    )
    .execute();
}

// Two saves read the same version; only the first raises it. Says whether this one did.
export async function raiseWorkflowVersion(
  db: Db,
  projectId: string,
  from: number,
): Promise<boolean> {
  const result = await db
    .updateTable('projects')
    .set({ workflowVersion: from + 1 })
    .where('id', '=', projectId)
    .where('workflowVersion', '=', from)
    .executeTakeFirst();

  return Number(result.numUpdatedRows) > 0;
}

export async function bumpWorkflowVersion(db: Db, projectId: string): Promise<void> {
  await db
    .updateTable('projects')
    .set((eb) => ({ workflowVersion: eb('workflowVersion', '+', 1) }))
    .where('id', '=', projectId)
    .execute();
}
