import { Search } from 'lucide-react';
import type { Ref } from 'react';
import { Icon } from '../../components';
import styles from './BottomSearch.module.css';

// A button drawn as the search capsule: the field itself is in the search layer at the top, where
// the keyboard never moves it (PT-300).
export function BottomSearch({
  onSearch,
  ref,
}: {
  onSearch: () => void;
  ref: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type="button"
      className={styles.search}
      aria-haspopup="dialog"
      onClick={onSearch}
    >
      <Icon icon={Search} />
      <span className={styles.placeholder}>Search</span>
    </button>
  );
}
