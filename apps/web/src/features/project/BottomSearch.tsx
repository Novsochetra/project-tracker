import type { KeyboardEvent } from 'react';
import { SearchField } from '../../components/SearchField';
import styles from './BottomSearch.module.css';
import { setListQuery, useListView } from './listViewStore';

// The keyboard's Search key has nothing to send: the list filters as you type, so it puts the
// keyboard away and shows the tickets it covered. An Enter that picks a Japanese or Chinese word
// is not it.
const closeKeyboard = (event: KeyboardEvent<HTMLInputElement>) => {
  if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur();
};

export function BottomSearch({ projectKey }: { projectKey: string }) {
  const { query } = useListView(projectKey);

  return (
    <SearchField
      aria-label="Search tickets"
      placeholder="Search"
      className={styles.search}
      value={query}
      onChange={(event) => setListQuery(projectKey, event.currentTarget.value)}
      onClear={() => setListQuery(projectKey, '')}
      onKeyDown={closeKeyboard}
    />
  );
}
