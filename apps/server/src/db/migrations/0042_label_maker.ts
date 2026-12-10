import type { Kysely } from 'kysely';

type SchemaDb = Kysely<unknown>;

// The agent that made a label, by its actor name, so the tracker can cap how many agents make
// (AGENT_LABELS_MAX) and the person sees who made one. '' for a person, which every label made
// before this is: only a person could make one then.
export async function up(db: SchemaDb): Promise<void> {
  await db.schema
    .alterTable('labels')
    .addColumn('created_by_agent', 'text', (col) => col.notNull().defaultTo(''))
    .execute();
}

export async function down(db: SchemaDb): Promise<void> {
  await db.schema.alterTable('labels').dropColumn('created_by_agent').execute();
}
