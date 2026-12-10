import { randomUUID } from 'node:crypto';
import { validateWorkflow, type Workflow, type workflowInput } from '@tracker/shared';
import type { z } from 'zod';
import type { Db, ProjectRow } from '../db/schema';
import { invalidInput, staleEdit } from '../errors';
import { updateProjectRow } from '../repositories/projects';
import { listStatusRows } from '../repositories/statuses';
import {
  clearStaleTicketSteps,
  deleteProjectArrows,
  deleteStepRows,
  insertArrowRows,
  insertStepRows,
  listArrowRows,
  listStepRows,
  raiseWorkflowVersion,
  updateStepRow,
} from '../repositories/workflowSteps';
import { inTransaction, notify, type UserContext } from './context';
import { requireProject } from './lookups';
import { toWorkflowArrow, toWorkflowStep } from './mappers';
import { planWorkflowSave, type SavePlan } from './workflowSave';

type WorkflowValues = z.output<typeof workflowInput>;

const STALE = 'The workflow changed since you opened it. Open it again to see the changes.';

async function readWorkflow(db: Db, project: ProjectRow): Promise<Workflow> {
  return {
    version: project.workflowVersion,
    steps: (await listStepRows(db, project.id)).map(toWorkflowStep),
    arrows: (await listArrowRows(db, project.id)).map(toWorkflowArrow),
  };
}

// One snapshot, so the version names the steps and arrows read with it even while a save lands:
// Postgres's default READ COMMITTED gives each statement its own; SQLite's transactions hold the
// database's write lock (db/sqliteDialect.ts), so no save lands between the reads.
export const getWorkflow = (ctx: UserContext, projectKey: string): Promise<Workflow> =>
  ctx.db
    .transaction()
    .setIsolationLevel('repeatable read')
    .execute(async (trx) => readWorkflow(trx, await requireProject(trx, ctx.scope, projectKey)));

// Arrows go first and come back whole, so no arrow points at a step while it is replaced.
async function applyPlan(db: Db, projectId: string, plan: SavePlan): Promise<void> {
  await deleteProjectArrows(db, projectId);
  await deleteStepRows(db, plan.removedIds);
  for (const { id, statusId, name, instructions, x, y, position } of plan.kept) {
    await updateStepRow(db, id, { statusId, name, instructions, x, y, position });
  }

  await insertStepRows(db, plan.added);
  await insertArrowRows(db, plan.arrows);
  await clearStaleTicketSteps(db, projectId);
}

// The whole graph is replaced in one transaction. Raising the version first holds the project's
// row, so of two saves made from the same version the second finds it raised and is refused.
export async function saveWorkflow(
  ctx: UserContext,
  projectKey: string,
  input: WorkflowValues,
): Promise<Workflow> {
  const saved = await inTransaction(ctx, async (trx) => {
    const project = await requireProject(trx, ctx.scope, projectKey);
    if (!(await raiseWorkflowVersion(trx, project.id, input.version))) throw staleEdit(STALE);

    const problem = validateWorkflow(input, await listStatusRows(trx, project.id));
    if (problem) throw invalidInput(problem.message);

    const now = ctx.now();
    const current = {
      steps: await listStepRows(trx, project.id),
      arrows: await listArrowRows(trx, project.id),
    };
    const context = { projectId: project.id, now, newId: randomUUID };
    await applyPlan(trx, project.id, planWorkflowSave(input, current, context));
    await updateProjectRow(trx, project.id, { updatedAt: now });

    const workflow = await readWorkflow(trx, { ...project, workflowVersion: input.version + 1 });

    return { projectId: project.id, workflow };
  });
  notify(ctx, saved.projectId);

  return saved.workflow;
}
