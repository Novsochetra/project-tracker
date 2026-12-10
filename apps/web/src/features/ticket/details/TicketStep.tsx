import type { TicketDetail } from '@tracker/shared';
import { Route } from 'lucide-react';
import { useWorkflow } from '../../../api/hooks/workflow';
import { Icon } from '../../../components';
import { ticketStepName } from './ticketStep';
import styles from './TicketStep.module.css';

interface TicketStepProps {
  detail: TicketDetail;
  // A row in the side panel's card, or a line under the phone's chips.
  variant: 'row' | 'line';
}

// Under the status: the workflow step the ticket is at, when its status has more than one.
export function TicketStep({ detail, variant }: TicketStepProps) {
  const workflow = useWorkflow(detail.project.key);
  const name = ticketStepName(detail.ticket, workflow.data?.steps);
  if (!name) return null;

  return (
    <div className={variant === 'row' ? styles.row : styles.line}>
      <span className={styles.icon}>
        <Icon icon={Route} />
      </span>
      <span className={styles.label}>Step</span>
      <span className={styles.value}>{name}</span>
    </div>
  );
}
