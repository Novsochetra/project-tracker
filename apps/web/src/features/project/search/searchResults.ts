import { matchesSearch, type TicketListItem } from '@tracker/shared';

// Enough to pick up where you left off without a screenful of rows under the keyboard.
export const RECENT_SHOWN = 10;

export interface ProjectSearchResults {
  label: 'Recent' | 'Tickets';
  tickets: TicketListItem[];
}

const newestFirst = (one: TicketListItem, other: TicketListItem) => other.updatedAt - one.updatedAt;

const isKey = (ticket: TicketListItem, wanted: string): boolean =>
  ticket.key.toLowerCase() === wanted;

// A key typed in full comes first, so the ticket asked for is the top row.
export function searchProjectTickets(
  tickets: readonly TicketListItem[],
  query: string,
): ProjectSearchResults {
  const wanted = query.trim().toLowerCase();
  if (!wanted)
    return { label: 'Recent', tickets: [...tickets].sort(newestFirst).slice(0, RECENT_SHOWN) };

  const found = tickets.filter((ticket) => matchesSearch(ticket, wanted)).sort(newestFirst);
  const exact = found.filter((ticket) => isKey(ticket, wanted));

  return {
    label: 'Tickets',
    tickets: [...exact, ...found.filter((ticket) => !isKey(ticket, wanted))],
  };
}
