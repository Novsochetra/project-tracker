import type { TicketDetail } from '@tracker/shared';
import { useId } from 'react';
import { DateRow, GroupedCard, SelectRow } from '../../../components';
import { LabelsRow } from '../../labels/LabelsRow';
import { TicketStep } from '../details/TicketStep';
import { useDetailFields } from '../details/useDetailFields';
import { FieldNote } from '../fields/FieldNote';
import { AssigneeRow } from './AssigneeRow';
import { PRIORITY_OPTIONS, statusOptions } from './detailOptions';
import styles from './SidePanel.module.css';

export function DetailsCard({ detail }: { detail: TicketDetail }) {
  const { ticket } = detail;
  const fields = useDetailFields(detail);
  const { assignee } = fields;
  const labels = detail.labels ?? [];
  const noteId = useId();

  return (
    <div className={styles.section}>
      <span className={styles.label}>Details</span>
      <GroupedCard dense>
        <SelectRow
          label="Status"
          options={statusOptions(detail.statuses)}
          value={ticket.statusId}
          onChange={fields.setStatus}
        />
        <TicketStep detail={detail} variant="row" />
        <SelectRow
          label="Priority"
          options={PRIORITY_OPTIONS}
          value={ticket.priority}
          onChange={fields.setPriority}
        />
        <AssigneeRow draft={assignee} describedBy={assignee.failed ? noteId : undefined} />
        <DateRow value={ticket.due} overdue={fields.overdue} onChange={fields.setDue} />
        <LabelsRow
          projectKey={detail.project.key}
          labels={labels}
          value={ticket.labelIds ?? []}
          subtitle={ticket.key}
          manageable
          onChange={fields.setLabels}
        />
      </GroupedCard>
      <FieldNote draft={assignee} subject="Assignee" id={noteId} />
    </div>
  );
}
