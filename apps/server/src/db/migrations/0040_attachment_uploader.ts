import type { Kysely } from 'kysely';

type SchemaDb = Kysely<unknown>;

// The API token that uploaded the file, so only it can attach the file while it is pending; null
// for the person's session and on a tracker without an owner. No foreign key: revoking a token
// leaves its files. Pending uploads from before this keep null and so count as the person's: an
// agent refused one of them uploads the file again, and every pending upload goes within a day.
export async function up(db: SchemaDb): Promise<void> {
  await db.schema.alterTable('attachments').addColumn('uploaded_by_token_id', 'text').execute();
}

export async function down(db: SchemaDb): Promise<void> {
  await db.schema.alterTable('attachments').dropColumn('uploaded_by_token_id').execute();
}
