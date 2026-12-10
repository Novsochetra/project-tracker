import type { KyselyPlugin, QueryId, RootOperationNode } from 'kysely';
import type { Db, TicketRow } from '../../src/db/schema';

export type PersonWrite = Partial<Pick<TicketRow, 'statusId' | 'stepId' | 'title' | 'description'>>;

// What the ticket held just after the racing call's own write to it, before its transaction ended.
export interface RaceWitness {
  afterWrite?: TicketRow;
}

const readsStatuses = (node: RootOperationNode): boolean =>
  node.kind === 'SelectQueryNode' && JSON.stringify(node).includes('"statuses"');

const writesTickets = (node: RootOperationNode): boolean =>
  node.kind === 'UpdateQueryNode' && JSON.stringify(node).includes('"tickets"');

function racePlugin(trx: Db, ticketId: string, personWrite: PersonWrite, witness: RaceWitness) {
  const reads = new Set<QueryId>();
  const writes = new Set<QueryId>();
  let landed = false;
  const ticket = () => trx.selectFrom('tickets').selectAll().where('id', '=', ticketId);
  const plugin: KyselyPlugin = {
    transformQuery({ node, queryId }) {
      if (readsStatuses(node)) reads.add(queryId);
      if (writesTickets(node)) writes.add(queryId);

      return node;
    },

    async transformResult({ queryId, result }) {
      if (!landed && reads.has(queryId)) {
        landed = true;
        await trx.updateTable('tickets').set(personWrite).where('id', '=', ticketId).execute();
      }

      if (writes.has(queryId)) witness.afterWrite = await ticket().executeTakeFirst();

      return result;
    },
  };

  return plugin;
}

// On Postgres (READ COMMITTED) the person's commit can land between an agent's read of the ticket
// and its write. SQLite and PGlite run one transaction at a time, so this runs the person's write
// inside the agent's transaction, just after its first read of the statuses. A refusal rolls the
// person's write back with it, so `witness` keeps what the ticket held when the agent's write ran.
export function racing(
  db: Db,
  ticketId: string,
  personWrite: PersonWrite,
  witness: RaceWitness = {},
): Db {
  const transaction = () => ({
    execute: <T>(work: (trx: Db) => Promise<T>) =>
      db
        .transaction()
        .execute((trx) => work(trx.withPlugin(racePlugin(trx, ticketId, personWrite, witness)))),
  });

  // Bound to the real Kysely, whose methods read its private fields.
  return new Proxy(db, {
    get(target, name) {
      if (name === 'transaction') return transaction;
      const value = Reflect.get(target, name, target) as unknown;

      return typeof value === 'function' ? (value as () => unknown).bind(target) : value;
    },
  });
}
