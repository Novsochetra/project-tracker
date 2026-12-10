import { errorMessage, type TrackerQuery } from '../../api';
import { Button, Spinner } from '../../components';
import styles from './WorkflowSheet.module.css';

// The editor needs the project's statuses and its saved workflow, so it waits for both.
export function WorkflowLoading({ queries }: { queries: ReadonlyArray<TrackerQuery<unknown>> }) {
  const failed = queries.find((query) => query.isError);
  if (!failed) {
    return (
      <div className={styles.loading}>
        <Spinner label="Loading workflow" />
      </div>
    );
  }

  return (
    <div className={styles.failed}>
      <p role="alert" className={styles.error}>
        {errorMessage(failed.error)}
      </p>
      <Button size="sm" onClick={() => queries.forEach((query) => void query.refetch())}>
        Try again
      </Button>
    </div>
  );
}
