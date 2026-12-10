import { sql } from 'kysely';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { MIGRATIONS } from '../../src/db/migrations';
import { createMigrator, migrateToLatest } from '../../src/db/migrator';
import type { Db } from '../../src/db/schema';
import { createBroadcaster } from '../../src/events/broadcaster';
import { createMemoryStorage } from '../../src/storage/memoryStorage';
import { clientFor, DIALECTS, openEmptyDatabase } from '../helpers/server';
import { arrowNames } from '../helpers/workflow';

const WORKFLOW = '0041_workflow';
const BEFORE = Object.fromEntries(Object.entries(MIGRATIONS).filter(([name]) => name < WORKFLOW));
const LAST_BEFORE = Object.keys(BEFORE).sort().at(-1) ?? '';

const STATUSES = [
  ['todo', 'To do'],
  ['in_progress', 'In progress'],
  ['in_review', 'Need review'],
  ['reviewed', 'Reviewed'],
  ['done', 'Done'],
] as const;

async function addProject(db: Db, id: string, key: string): Promise<void> {
  await sql`insert into projects (id, name, key, description, repo, color, next_num, created_at,
    updated_at) values (${id}, ${key}, ${key}, '', '', '#5B5BD6', 2, 1000, 1000)`.execute(db);
}

// Statuses listed out of order, as a person who reordered them leaves their rows.
async function addStatuses(
  db: Db,
  projectId: string,
  statuses: readonly (readonly [string, string])[],
) {
  for (const [index, [category, name]] of [...statuses.entries()].reverse()) {
    await sql`insert into statuses (id, project_id, name, category, color, position, created_at)
      values (${`${projectId}-${category}`}, ${projectId}, ${name}, ${category}, '#8E8E99',
      ${index}, 1000)`.execute(db);
  }
}

async function oldTracker(db: Db): Promise<void> {
  expect((await createMigrator(db, BEFORE).migrateToLatest()).error).toBeUndefined();
  await addProject(db, 'p-mob', 'MOB');
  await addStatuses(db, 'p-mob', STATUSES);
  await sql`insert into tickets (id, project_id, num, status_id, rank, title, description,
    priority, assignee, due, created_at, updated_at) values ('t1', 'p-mob', 1, 'p-mob-todo', 0,
    'Crash', '', 'medium', '', '', 1000, 1000)`.execute(db);
  await addProject(db, 'p-blog', 'BLOG');
  await addStatuses(db, 'p-blog', [
    ['todo', 'Ideas'],
    ['in_progress', 'Drafting'],
    ['done', 'Published'],
  ]);
  await addProject(db, 'p-empty', 'EMPTY');
}

describe.each(DIALECTS)('migration 0041 on a tracker in use (%s)', (dialect) => {
  it('gives every project the default graph of its statuses, at version 0', async () => {
    const db = openEmptyDatabase(dialect);
    try {
      await oldTracker(db);
      await migrateToLatest(db);
      const client = clientFor(
        createApp({ db, storage: createMemoryStorage(), events: createBroadcaster() }),
      );

      const mob = await client.getWorkflow('MOB');
      expect(mob.version).toBe(0);
      expect(mob.steps.map((step) => [step.id, step.statusId, step.name, step.position])).toEqual(
        STATUSES.map(([category, name], index) => [
          `step-p-mob-${category}`,
          `p-mob-${category}`,
          name,
          index,
        ]),
      );
      expect(mob.steps.map((step) => step.x)).toEqual([0, 320, 640, 960, 1280]);
      // What claim, submit and review did before 0041, written out: the backfill is frozen.
      expect(mob.arrows.map((arrow) => [arrow.id, arrow.toStepId])).toEqual([
        ['step-p-mob-todo-claim', 'step-p-mob-in_progress'],
        ['step-p-mob-todo-submit', 'step-p-mob-in_review'],
        ['step-p-mob-in_progress-submit', 'step-p-mob-in_review'],
        ['step-p-mob-in_review-submit', 'step-p-mob-in_review'],
        ['step-p-mob-in_review-approve', 'step-p-mob-reviewed'],
        ['step-p-mob-in_review-request_changes', 'step-p-mob-todo'],
        ['step-p-mob-reviewed-submit', 'step-p-mob-in_review'],
      ]);
      expect(mob.arrows.map((arrow) => arrow.position)).toEqual([0, 1, 2, 3, 4, 5, 6]);

      const blog = await client.getWorkflow('BLOG');
      expect(arrowNames(blog)).toEqual([
        'Ideas -claim-> Drafting',
        'Ideas -submit-> Drafting',
        'Drafting -submit-> Drafting',
      ]);
      expect(await client.getWorkflow('EMPTY')).toEqual({ version: 0, steps: [], arrows: [] });
      expect((await client.getTicket('MOB-1')).ticket.stepId).toBeNull();
    } finally {
      await db.destroy();
    }
  });

  it('takes the graph away on rollback and gives it again', async () => {
    const db = openEmptyDatabase(dialect);
    try {
      await oldTracker(db);
      await migrateToLatest(db);
      const rollback = await createMigrator(db).migrateTo(LAST_BEFORE);
      expect(rollback.error).toBeUndefined();
      const tables = await db.introspection.getTables();
      expect(tables.map((table) => table.name)).not.toContain('workflow_steps');

      await migrateToLatest(db);
      const steps = await db.selectFrom('workflowSteps').select('id').execute();
      expect(steps).toHaveLength(8);
    } finally {
      await db.destroy();
    }
  });
});
