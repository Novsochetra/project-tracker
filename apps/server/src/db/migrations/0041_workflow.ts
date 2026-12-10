import { defaultWorkflow, type Status, type StatusCategory } from '@tracker/shared';
import { sql, type Kysely } from 'kysely';

type SchemaDb = Kysely<unknown>;

async function createSteps(db: SchemaDb): Promise<void> {
  await db.schema
    .createTable('workflow_steps')
    .addColumn('id', 'text', (col) => col.primaryKey())
    .addColumn('project_id', 'text', (col) =>
      col.notNull().references('projects.id').onDelete('cascade'),
    )
    .addColumn('status_id', 'text', (col) =>
      col.notNull().references('statuses.id').onDelete('cascade'),
    )
    .addColumn('name', 'text', (col) => col.notNull())
    .addColumn('instructions', 'text', (col) => col.notNull().defaultTo(''))
    .addColumn('x', 'integer', (col) => col.notNull())
    .addColumn('y', 'integer', (col) => col.notNull())
    .addColumn('position', 'integer', (col) => col.notNull())
    .addColumn('created_at', 'bigint', (col) => col.notNull())
    .execute();
  await db.schema
    .createIndex('workflow_steps_project_idx')
    .on('workflow_steps')
    .column('project_id')
    .execute();
}

async function createArrows(db: SchemaDb): Promise<void> {
  await db.schema
    .createTable('workflow_arrows')
    .addColumn('id', 'text', (col) => col.primaryKey())
    .addColumn('project_id', 'text', (col) =>
      col.notNull().references('projects.id').onDelete('cascade'),
    )
    .addColumn('from_step_id', 'text', (col) =>
      col.notNull().references('workflow_steps.id').onDelete('cascade'),
    )
    .addColumn('to_step_id', 'text', (col) =>
      col.notNull().references('workflow_steps.id').onDelete('cascade'),
    )
    .addColumn('action', 'text', (col) => col.notNull())
    .addColumn('condition', 'text', (col) => col.notNull().defaultTo(''))
    .addColumn('position', 'integer', (col) => col.notNull())
    .addUniqueConstraint('workflow_arrows_from_to_action_unique', [
      'from_step_id',
      'to_step_id',
      'action',
    ])
    .execute();
  await db.schema
    .createIndex('workflow_arrows_project_idx')
    .on('workflow_arrows')
    .column('project_id')
    .execute();
}

// No foreign key on tickets.step_id: SQLite can't drop a column that has one, and down() must. The
// server clears it in code when its step goes; null means the first step of the ticket's status.
// The version starts at 0 and every save raises it, so two saves can't overwrite each other.
async function addColumns(db: SchemaDb): Promise<void> {
  await db.schema.alterTable('tickets').addColumn('step_id', 'text').execute();
  await db.schema
    .alterTable('projects')
    .addColumn('workflow_version', 'integer', (col) => col.notNull().defaultTo(0))
    .execute();
}

interface StatusRecord {
  id: string;
  project_id: string;
  name: string;
  category: StatusCategory;
  position: number;
  created_at: number | string;
}

const toStatus = (row: StatusRecord): Status => ({
  id: row.id,
  projectId: row.project_id,
  name: row.name,
  category: row.category,
  color: '',
  position: Number(row.position),
  createdAt: Number(row.created_at),
});

async function insertDefaultWorkflow(db: SchemaDb, projectId: string, statuses: Status[]) {
  const { steps, arrows } = defaultWorkflow(statuses);
  const at = Date.now();
  for (const [position, step] of steps.entries()) {
    await sql`insert into workflow_steps (id, project_id, status_id, name, instructions, x, y,
      position, created_at) values (${step.id}, ${projectId}, ${step.statusId}, ${step.name}, '',
      ${step.x}, ${step.y}, ${position}, ${at})`.execute(db);
  }

  for (const [position, arrow] of arrows.entries()) {
    await sql`insert into workflow_arrows (id, project_id, from_step_id, to_step_id, action,
      condition, position) values (${arrow.id}, ${projectId}, ${arrow.fromStepId},
      ${arrow.toStepId}, ${arrow.action}, '', ${position})`.execute(db);
  }
}

// Every project gets the graph that does what claim, submit and review did before (architecture
// §1.2), so nothing an agent does changes until the person draws another one.
async function giveEveryProjectTheDefault(db: SchemaDb): Promise<void> {
  const { rows } = await sql<StatusRecord>`select id, project_id, name, category, position,
    created_at from statuses`.execute(db);
  const byProject = new Map<string, Status[]>();
  for (const row of rows) {
    byProject.set(row.project_id, [...(byProject.get(row.project_id) ?? []), toStatus(row)]);
  }

  for (const [projectId, statuses] of byProject) {
    await insertDefaultWorkflow(db, projectId, statuses);
  }
}

export async function up(db: SchemaDb): Promise<void> {
  await createSteps(db);
  await createArrows(db);
  await addColumns(db);
  await giveEveryProjectTheDefault(db);
}

export async function down(db: SchemaDb): Promise<void> {
  await db.schema.alterTable('projects').dropColumn('workflow_version').execute();
  await db.schema.alterTable('tickets').dropColumn('step_id').execute();
  await db.schema.dropIndex('workflow_arrows_project_idx').execute();
  await db.schema.dropTable('workflow_arrows').execute();
  await db.schema.dropIndex('workflow_steps_project_idx').execute();
  await db.schema.dropTable('workflow_steps').execute();
}
