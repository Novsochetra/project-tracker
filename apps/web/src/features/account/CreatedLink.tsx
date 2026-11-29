import { Copy } from 'lucide-react';
import { useRef } from 'react';
import { Button } from '../../components';
import { useRevealOnShow } from '../../lib/useRevealOnShow';
import { useCopyCommand, type CopyMessages } from '../connect/useCopyCommand';
import styles from './Invites.module.css';

export interface CreatedLinkProps {
  label: string;
  title: string;
  warning: string;
  link: string;
  copied: CopyMessages;
  onDone: () => void;
  // The list beside it is still fetching, which can move it (useRevealOnShow).
  settling: boolean;
}

// The server keeps only the link's hash, so this is the one time anyone sees it.
export function CreatedLink(props: CreatedLinkProps) {
  const { label, title, warning, link, copied, onDone, settling } = props;
  const { copy, blocked } = useCopyCommand();
  const cardRef = useRef<HTMLDivElement>(null);
  useRevealOnShow(cardRef, settling);

  return (
    <div
      ref={cardRef}
      tabIndex={-1}
      role="group"
      aria-label={label}
      className={`${styles.created} fade-in`}
    >
      <p className={styles.createdTitle}>{title}</p>
      <code className={styles.link}>{link}</code>
      <p className={styles.warning}>{warning}</p>
      <div className={styles.actions}>
        <Button size="sm" icon={Copy} onClick={() => copy(link, copied)}>
          Copy link
        </Button>
        <Button size="sm" variant="text" onClick={onDone}>
          Done
        </Button>
      </div>
      {blocked && (
        <p role="alert" className={`${styles.error} fade-in`}>
          {blocked}
        </p>
      )}
    </div>
  );
}
