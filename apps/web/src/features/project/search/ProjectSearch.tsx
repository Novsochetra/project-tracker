import type { ProjectBoard, Status, TicketListItem } from '@tracker/shared';
import {
  useEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { StatusGlyph } from '../../../components';
import { DURATION } from '../../../design/motion';
import { prefersReducedMotionNow } from '../../../lib/media';
import { SearchField } from '../../../components/SearchField';
import { FlipFrame, FlipGhosts } from '../../../flip';
import { useKeyboardInset } from '../../../gestures/useKeyboardInset';
import { useNavigation, useScreen } from '../../../navigation';
import { useScrollEdge } from '../../../overlays/useScrollEdge';
import { usePresence } from '../../../overlays/usePresence';
import { useSheetSound } from '../../../sound';
import { searchProjectTickets } from './searchResults';
import styles from './ProjectSearch.module.css';
import type { ProjectSearchState } from './useProjectSearch';
import { useSearchOverlay } from './useSearchOverlay';

interface ResultRowProps {
  ticket: TicketListItem;
  status: Status | undefined;
  onOpen: () => void;
}

function ResultRow({ ticket, status, onOpen }: ResultRowProps) {
  return (
    <li data-flip={`ticket:${ticket.id}`}>
      <button type="button" className={styles.row} onClick={onOpen}>
        <span className={styles.glyph}>
          {status && (
            <StatusGlyph category={status.category} color={status.color} animated={false} />
          )}
        </span>
        <span className={styles.key}>{ticket.key}</span>{' '}
        <span className={styles.title}>{ticket.title || 'Untitled'}</span>{' '}
        <span className={styles.status}>{status?.name}</span>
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
// Focus moves to the layer rather than to the page, so Tab stays in it.
function onFieldKey(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;

  event.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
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
  const { isTop } = useScreen();
  const layerRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  useSearchOverlay(search.open && isTop, search.cancel, layerRef);
  useScrollEdge(resultsRef, headerRef);
  // The results pad their end by the keyboard, so every row can be scrolled into sight. The layer
  // itself covers the whole screen, so the late viewport events never uncover what is behind it.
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
      ref={layerRef}
      className={styles.layer}
      style={{ '--search-keyboard': `${inset}px` } as CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-label="Search tickets"
      tabIndex={-1}
    >
      <div ref={headerRef} className={styles.header}>
        <SearchField
          ref={inputRef}
          filled
          aria-label="Search tickets"
          placeholder="Search"
          className={styles.field}
          value={search.query}
          onChange={(event) => search.setQuery(event.currentTarget.value)}
          onClear={() => search.setQuery('')}
          onKeyDown={onFieldKey}
        />
        <button type="button" className={styles.cancel} onClick={search.cancel}>
          Cancel
        </button>
      </div>
      <FlipFrame frameRef={resultsRef} className={styles.results} watch={[results, empty]}>
        {results.tickets.length > 0 && (
          <h2
            key={results.label}
            data-flip={`label:${results.label}`}
            className={styles.sectionLabel}
          >
            {results.label}
          </h2>
        )}
        {/* Always there, so it grows from nothing and shrinks away with its rows (PT-301). */}
        <div className={styles.card} data-flip="card" data-flip-box="">
          <FlipGhosts />
          {results.tickets.length > 0 && (
            <ul className={styles.list} aria-label={results.label}>
              {results.tickets.map((ticket) => (
                <ResultRow
                  key={ticket.id}
                  ticket={ticket}
                  status={statusOf(ticket)}
                  onOpen={() => push({ name: 'ticket', key: board.project.key, num: ticket.num })}
                />
              ))}
            </ul>
          )}
        </div>
        {/* Always there and never display: none, so a screen reader hears the text arrive. */}
        <p role="status" className={styles.statusLine}>
          {empty && (
            <span data-flip="empty" className={styles.empty}>
              {empty}
            </span>
          )}
        </p>
      </FlipFrame>
    </div>
  );
}

// Phone search as iOS's: a layer over the screen with the field at the top, where the keyboard
// never moves it, and the results scrolling between it and the keyboard (PT-300).
export function ProjectSearch({ board, search, inputRef }: ProjectSearchProps) {
  const { mounted, onExited } = usePresence(search.open);
  useSheetSound(search.open);
  useExit(search.open, mounted, onExited);
  if (!mounted) return null;

  return (
    <div className={styles.presence} data-closing={search.open ? undefined : ''}>
      <SearchLayer board={board} search={search} inputRef={inputRef} />
    </div>
  );
}
