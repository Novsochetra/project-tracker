import { randomUUID } from 'node:crypto';
import type { LabelRow } from '../../src/db/labelTables';
import type { Db } from '../../src/db/schema';

export interface SeededLabels {
  agent: string[];
  person: string[];
}

const seededRow = (projectId: string, name: string, createdByAgent: string): LabelRow => ({
  id: randomUUID(),
  projectId,
  name,
  color: '#8E8E99',
  template: '',
  instructions: '',
  position: 100,
  createdAt: 1,
  createdByAgent,
});

// Straight into the table, as the API would take a request per label.
export async function seedLabels(
  db: Db,
  projectId: string,
  counts: { agent: number; person: number },
): Promise<SeededLabels> {
  const agent = Array.from({ length: counts.agent }, (_, index) =>
    seededRow(projectId, `agent-${index}`, 'Seeder'),
  );
  const person = Array.from({ length: counts.person }, (_, index) =>
    seededRow(projectId, `person-${index}`, ''),
  );
  const rows = [...agent, ...person];
  if (rows.length > 0) await db.insertInto('labels').values(rows).execute();

  return { agent: agent.map((row) => row.id), person: person.map((row) => row.id) };
}
