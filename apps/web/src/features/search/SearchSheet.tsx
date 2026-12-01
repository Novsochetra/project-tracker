import clsx from 'clsx';
import { useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from 'react';
import { errorMessage } from '../../api';
import type { SheetProps } from '../../app/sheets/types';
import { SearchField } from '../../components/SearchField';
import { FLIP_HOLD_MS, FlipFrame } from '../../flip';
import { useHeldFor } from '../../lib/useHeldFor';
import { useIsPhone } from '../../lib/media';
import { Sheet, SheetTextButton } from '../../overlays';
import styles from './SearchPalette.module.css';
import { SearchOption } from './SearchOption';
import { useSearchPalette } from './useSearchPalette';

const LIST_ID = 'search-results';

type Palette = ReturnType<typeof useSearchPalette>;

interface StatusText {
  kind: 'searching' | 'none';
  text: string;
}

// "Searching…" only once a search is slow: a quick answer replaces the rows it holds (`hold`
// below) without the words flashing between them.
function statusText({ items, pending, text }: Palette, slow: boolean): StatusText | null {
  if (items.length > 0) return null;
  if (pending) return slow ? { kind: 'searching', text: 'Searching…' } : null;

  return text.trim() ? { kind: 'none', text: `No matches for “${text.trim()}”` } : null;
}

// Outside the listbox, which may hold only options. Always there, so a screen reader hears it
// change. Keyed by kind, not text, so typing on changes the words in place.
function StatusLine({ palette, status }: { palette: Palette; status: StatusText | null }) {
  const { query } = palette;
  if (palette.items.length === 0 && query.isError && !query.data) {
    return (
      <p role="alert" className={clsx(styles.status, styles.statusText)}>
        {errorMessage(query.error)}
      </p>
    );
  }

  return (
    <p role="status" className={styles.status}>
      {status && (
        <span data-flip={`status:${status.kind}`} className={styles.statusText}>
          {status.text}
        </span>
      )}
    </p>
  );
}

// Inside the frame, whose motion is read after its children's layout effects: the scroll to the
// highlight is part of the change it moves, so typing after the arrows scrolled never jumps.
function ScrollToActive({ activeId }: { activeId: string | undefined }) {
  // jsdom has no scrollIntoView.
  useLayoutEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeId]);

  return null;
}

function Results({ palette }: { palette: Palette }) {
  const { pending } = palette;
  const slow = useHeldFor(pending, FLIP_HOLD_MS);
  const status = statusText(palette, slow);
  // Recent tickets never stand in for results (useTicketSearch), but their copies hold while the
  // first results are on the way, so the rows that stay glide instead of blinking out and in.
  const hold = pending && palette.items.length === 0 && !slow;

  return (
    <FlipFrame className={styles.results} watch={[palette.sections, status?.kind]} hold={hold}>
      <div id={LIST_ID} role="listbox" aria-label="Results" className={styles.listbox}>
        {palette.sections.map((section) => (
          <div key={section.label} role="group" aria-label={section.label}>
            <div
              className={styles.sectionLabel}
              data-flip={`label:${section.label}`}
              aria-hidden="true"
            >
              {section.label}
            </div>
            <div className={styles.options}>
              {section.items.map((item) => (
                <SearchOption
                  key={item.id}
                  item={item}
                  active={item.id === palette.activeId}
                  terms={palette.terms}
                  onHover={() => palette.highlightItem(item)}
                  onOpen={() => palette.open(item)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      <StatusLine palette={palette} status={status} />
      <ScrollToActive activeId={palette.activeId} />
    </FlipFrame>
  );
}

function KeyHints() {
  return (
    <p className={styles.hints} aria-hidden="true">
      <span>
        <kbd>↑</kbd>
        <kbd>↓</kbd> to move
      </span>
      <span>
        <kbd>↵</kbd> to open
      </span>
      <span>
        <kbd>esc</kbd> to close
      </span>
    </p>
  );
}

// Shift-Tab from Close would land on the last result, which takes no Tab stop of its own.
function backToField(event: KeyboardEvent, field: RefObject<HTMLInputElement | null>) {
  if (event.key !== 'Tab' || !event.shiftKey || !field.current) return;
  event.preventDefault();
  field.current.focus();
}

export function SearchSheet({ open, onClose }: SheetProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const palette = useSearchPalette(onClose);
  const isPhone = useIsPhone();

  return (
    <Sheet
      open={open}
      onClose={onClose}
      label="Search"
      title="Search"
      plain
      left={
        <SheetTextButton onClick={onClose} onKeyDown={(event) => backToField(event, inputRef)}>
          Close
        </SheetTextButton>
      }
      initialFocusRef={inputRef}
    >
      <div className={styles.palette}>
        <div className={styles.field}>
          <SearchField
            ref={inputRef}
            className={styles.searchField}
            aria-label="Search projects and tickets"
            placeholder="Projects, ticket keys, titles, descriptions"
            role="combobox"
            aria-expanded="true"
            aria-controls={LIST_ID}
            aria-autocomplete="list"
            aria-activedescendant={palette.activeId}
            value={palette.text}
            onChange={palette.onChange}
            onKeyDown={palette.onKeyDown}
          />
        </div>
        <Results palette={palette} />
        {!isPhone && <KeyHints />}
      </div>
    </Sheet>
  );
}
