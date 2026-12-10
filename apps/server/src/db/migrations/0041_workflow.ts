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

// tickets.step_id has no foreign key. A key would not keep it right: a save can move a step to
// another status, which breaks no key, so the server clears step ids that no longer fit in code
// after every change to the graph anyway (clearStaleTicketSteps). And the data move copies tickets
// before workflow_steps, which a key from tickets to steps would refuse. Null means the first step
// of the ticket's status. The version starts at 0 and every change to the graph raises it, so two
// saves can't overwrite each other.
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
  category: string;
  position: number | string;
  created_at: number | string;
}

interface FrozenStatus {
  id: string;
  projectId: string;
  name: string;
  category: string;
  position: number;
  createdAt: number;
}

type Action = 'claim' | 'submit' | 'approve' | 'request_changes';

// A frozen copy of shared resolveStatus's fallbacks and defaultWorkflow as they were when 0041 was
// written: a data migration must not change with later code.
const STEP_SPACING = 320;

const FALLBACKS: Readonly<Record<string, readonly string[]>> = {
  todo: ['todo'],
  in_progress: ['in_progress', 'todo'],
  in_review: ['in_review', 'reviewed', 'in_progress'],
  reviewed: ['reviewed', 'in_review', 'in_progress'],
};

const toStatus = (row: StatusRecord): FrozenStatus => ({
  id: row.id,
  projectId: row.project_id,
  name: row.name,
  category: row.category,
  position: Number(row.position),
  createdAt: Number(row.created_at),
});

const compareIds = (left: string, right: string): number =>
  left < right ? -1 : Number(left > right);

const byOrder = (left: FrozenStatus, right: FrozenStatus): number =>
  left.position - right.position ||
  left.createdAt - right.createdAt ||
  compareIds(left.id, right.id);

// Statuses come sorted. The last resort skips Done, as agents never move a ticket there.
function resolve(statuses: readonly FrozenStatus[], category: string): FrozenStatus {
  for (const candidate of FALLBACKS[category] ?? []) {
    const found = statuses.find((status) => status.category === candidate);
    if (found) return found;
  }

  return statuses.find((status) => status.category !== 'done') ?? statuses[0]!;
}

const stepIdOf = (status: FrozenStatus): string => `step-${status.id}`;

// Claim from To do to In progress, and in an In progress no claim leads to it stays; submit from
// any status but Done; review from Need review. A target that is the status itself is an arrow
// back to its own step.
function targetsOf(
  status: FrozenStatus,
  statuses: readonly FrozenStatus[],
  claimedId: string | undefined,
): [Action, FrozenStatus | undefined][] {
  if (status.category === 'done') return [];

  const resumes = status.category === 'in_progress' && status.id !== claimedId;
  const claim = status.category === 'todo' ? resolve(statuses, 'in_progress') : undefined;
  const reviews = status.category === 'in_review';

  return [
    ['claim', claim ?? (resumes ? status : undefined)],
    ['submit', resolve(statuses, 'in_review')],
    ['approve', reviews ? resolve(statuses, 'reviewed') : undefined],
    ['request_changes', reviews ? resolve(statuses, 'todo') : undefined],
  ];
}

interface FrozenArrow {
  id: string;
  fromStepId: string;
  toStepId: string;
  action: Action;
}

function defaultArrows(statuses: readonly FrozenStatus[]): FrozenArrow[] {
  const hasTodo = statuses.some((status) => status.category === 'todo');
  const claimedId = hasTodo ? resolve(statuses, 'in_progress').id : undefined;

  return statuses.flatMap((status) =>
    targetsOf(status, statuses, claimedId).flatMap(([action, target]) =>
      target && target.category !== 'done'
        ? [
            {
              id: `${stepIdOf(status)}-${action}`,
              fromStepId: stepIdOf(status),
              toStepId: stepIdOf(target),
              action,
            },
          ]
        : [],
    ),
  );
}

async function insertDefaultWorkflow(db: SchemaDb, statuses: readonly FrozenStatus[]) {
  const at = Date.now();
  for (const [position, status] of statuses.entries()) {
    await sql`insert into workflow_steps (id, project_id, status_id, name, instructions, x, y,
      position, created_at) values (${stepIdOf(status)}, ${status.projectId}, ${status.id},
      ${status.name}, '', ${position * STEP_SPACING}, 0, ${position}, ${at})`.execute(db);
  }

  for (const [position, arrow] of defaultArrows(statuses).entries()) {
    await sql`insert into workflow_arrows (id, project_id, from_step_id, to_step_id, action,
      condition, position) values (${arrow.id}, ${statuses[0]!.projectId}, ${arrow.fromStepId},
      ${arrow.toStepId}, ${arrow.action}, '', ${position})`.execute(db);
  }
}

// Every project gets the graph that does what claim, submit and review did before (architecture
// §1.2), so nothing an agent does changes until the person draws another one. SQL orders the rows
// by numbers and ids only, which sort alike in both databases; the sort in code decides.
async function giveEveryProjectTheDefault(db: SchemaDb): Promise<void> {
  const { rows } = await sql<StatusRecord>`select id, project_id, name, category, position,
    created_at from statuses order by position, created_at, id`.execute(db);
  const byProject = new Map<string, FrozenStatus[]>();
  for (const row of rows) {
    byProject.set(row.project_id, [...(byProject.get(row.project_id) ?? []), toStatus(row)]);
  }

  for (const statuses of byProject.values()) {
    await insertDefaultWorkflow(db, [...statuses].sort(byOrder));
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
