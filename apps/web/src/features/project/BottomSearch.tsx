import { Search } from 'lucide-react';
import type { Ref } from 'react';
import { Icon } from '../../components';
import styles from './BottomSearch.module.css';

// A button drawn as the search capsule: the field itself is in the search layer at the top, where
// the keyboard never moves it (PT-300).
interface BottomSearchProps {
  expanded: boolean;
  onSearch: () => void;
  ref: Ref<HTMLButtonElement>;
}

export function BottomSearch({ expanded, onSearch, ref }: BottomSearchProps) {
  return (
    <button
      ref={ref}
      type="button"
      className={styles.search}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      onClick={onSearch}
    >
      <Icon icon={Search} />
      <span className={styles.placeholder}>Search</span>
    </button>
  );
}
