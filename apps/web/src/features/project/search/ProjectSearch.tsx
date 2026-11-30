import type { ProjectBoard, Status, TicketListItem } from '@tracker/shared';
import { useEffect, useMemo, type CSSProperties, type KeyboardEvent, type RefObject } from 'react';
import { StatusGlyph } from '../../../components';
import { DURATION } from '../../../design/motion';
import { prefersReducedMotionNow } from '../../../lib/media';
import { SearchField } from '../../../components/SearchField';
import { useKeyboardInset } from '../../../gestures/useKeyboardInset';
import { useNavigation } from '../../../navigation';
import { lockBodyScroll } from '../../../overlays/scrollLock';
import { usePresence } from '../../../overlays/usePresence';
import { useSheetSound } from '../../../sound';
import { searchProjectTickets } from './searchResults';
import styles from './ProjectSearch.module.css';
import type { ProjectSearchState } from './useProjectSearch';

interface ResultRowProps {
  ticket: TicketListItem;
  status: Status | undefined;
  onOpen: () => void;
}

function ResultRow({ ticket, status, onOpen }: ResultRowProps) {
  return (
    <li>
      <button type="button" className={styles.row} onClick={onOpen}>
        {status && (
          <StatusGlyph
            category={status.category}
            color={status.color}
            animated={false}
            className={styles.glyph}
          />
        )}
        <span className={styles.key}>{ticket.key}</span>{' '}
        <span className={styles.title}>{ticket.title || 'Untitled'}</span>{' '}
        {status && <span className={styles.status}>{status.name}</span>}
      </button>
    </li>
  );
}

function statusLine(query: string, count: number): string {
  const wanted = query.trim();
  if (count > 0) return '';

  return wanted ? `No matches for “${wanted}”` : 'No tickets yet';
}

// The keyboard's Search key has nothing to send: results show as you type, so it puts the keyboard
// away and shows the rows it covered. An Enter that picks a Japanese or Chinese word is not it.
function onFieldKey(event: KeyboardEvent<HTMLInputElement>, cancel: () => void): void {
  if (event.key === 'Escape') cancel();
  else if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur();
}

function useScrollLock(open: boolean): void {
  useEffect(() => (open ? lockBodyScroll() : undefined), [open]);
}

// A timer, not animationend, which never comes while the page is hidden or the motion is off.
function useExit(open: boolean, mounted: boolean, onExited: () => void): void {
  useEffect(() => {
    if (open || !mounted) return;
    const timer = setTimeout(onExited, prefersReducedMotionNow() ? 0 : DURATION.sheetOut);

    return () => clearTimeout(timer);
  }, [open, mounted, onExited]);
}

interface ProjectSearchProps {
  board: ProjectBoard;
  search: ProjectSearchState;
  inputRef: RefObject<HTMLInputElement | null>;
}

function SearchLayer({ board, search, inputRef }: ProjectSearchProps) {
  const { push } = useNavigation();
  // The layer ends where the keyboard starts, so every result can be scrolled into sight. Only
  // its bottom edge follows the keyboard, behind it, so the lag of the viewport's events never
  // shows.
  const { inset } = useKeyboardInset();
  const results = useMemo(
    () => searchProjectTickets(board.tickets, search.query),
    [board.tickets, search.query],
  );
  const statusOf = (ticket: TicketListItem) =>
    board.statuses.find((status) => status.id === ticket.statusId);
  const empty = statusLine(search.query, results.tickets.length);

  return (
    <div
      className={styles.layer}
      style={{ '--search-keyboard': `${inset}px` } as CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-label="Search tickets"
    >
      <div className={styles.header}>
        <SearchField
          ref={inputRef}
          filled
          aria-label="Search tickets"
          placeholder="Search"
          className={styles.field}
          value={search.query}
          onChange={(event) => search.setQuery(event.currentTarget.value)}
          onClear={() => search.setQuery('')}
          onKeyDown={(event) => onFieldKey(event, search.cancel)}
        />
        <button type="button" className={styles.cancel} onClick={search.cancel}>
          Cancel
        </button>
      </div>
      <div className={styles.results}>
        {results.tickets.length > 0 && (
          <>
            <h2 className={styles.sectionLabel}>{results.label}</h2>
            <ul className={styles.card} aria-label={results.label}>
              {results.tickets.map((ticket) => (
                <ResultRow
                  key={ticket.id}
                  ticket={ticket}
                  status={statusOf(ticket)}
                  onOpen={() => push({ name: 'ticket', key: board.project.key, num: ticket.num })}
                />
              ))}
            </ul>
          </>
        )}
        <p role="status" className={styles.empty}>
          {empty}
        </p>
      </div>
    </div>
  );
}

// Phone search as iOS's: a layer over the screen with the field at the top, where the keyboard
// never moves it, and the results scrolling between it and the keyboard (PT-300).
export function ProjectSearch({ board, search, inputRef }: ProjectSearchProps) {
  const { mounted, onExited } = usePresence(search.open);
  useSheetSound(search.open);
  useScrollLock(search.open);
  useExit(search.open, mounted, onExited);
  if (!mounted) return null;

  return (
    <div className={styles.presence} data-closing={search.open ? undefined : ''}>
      <SearchLayer board={board} search={search} inputRef={inputRef} />
    </div>
  );
}
