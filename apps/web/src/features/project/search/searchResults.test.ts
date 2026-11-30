import { describe, expect, it } from 'vitest';
import { listItem, STATUS } from '../../../api/test/fixtures';
import { RECENT_SHOWN, searchProjectTickets } from './searchResults';

const keys = (query: string, tickets = sample()) =>
  searchProjectTickets(tickets, query).tickets.map((ticket) => ticket.key);

function sample() {
  return [
    listItem(1, STATUS.todo, 0, { title: 'Login crash', updatedAt: 10 }),
    listItem(12, STATUS.todo, 1, { title: 'Crash on upload', updatedAt: 30 }),
    listItem(2, STATUS.done, 0, { title: 'Settings screen', updatedAt: 20 }),
  ];
}

describe('searchProjectTickets', () => {
  it('shows the most recently changed tickets while the field is empty', () => {
    const many = Array.from({ length: RECENT_SHOWN + 3 }, (_, i) =>
      listItem(i + 1, STATUS.todo, i, { updatedAt: i }),
    );
    const results = searchProjectTickets(many, '  ');
    expect(results.label).toBe('Recent');
    expect(results.tickets).toHaveLength(RECENT_SHOWN);
    expect(results.tickets[0]?.key).toBe(`MOB-${RECENT_SHOWN + 3}`);
  });

  it('matches titles and keys in any case, newest first', () => {
    expect(searchProjectTickets(sample(), 'crash').label).toBe('Tickets');
    expect(keys('CRASH')).toEqual(['MOB-12', 'MOB-1']);
    expect(keys('nothing like it')).toEqual([]);
  });

  it('puts a key typed in full first', () => {
    expect(keys('mob-1')).toEqual(['MOB-1', 'MOB-12']);
  });
});
