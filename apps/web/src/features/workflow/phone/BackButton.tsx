import { ChevronLeft } from 'lucide-react';
import { SheetTextButton } from '../../../overlays';
import styles from './Phone.module.css';

// A pushed step screen goes back to the list, as a navigation bar's back button does.
export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <SheetTextButton className={styles.back} onClick={onClick}>
      <ChevronLeft size={22} aria-hidden="true" />
      Steps
    </SheetTextButton>
  );
}
