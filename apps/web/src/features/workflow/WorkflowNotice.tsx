import clsx from 'clsx';
import { Button } from '../../components';
import type { WorkflowEditor } from './useWorkflowEditor';
import styles from './WorkflowSheet.module.css';

export const STALE_MESSAGE = 'The workflow changed since you opened it.';

// What kept the last save from landing: someone saved first (reload theirs), or the tracker said
// no. Problems the draft has show on the step or arrow they concern instead.
export function WorkflowNotice({ editor }: { editor: WorkflowEditor }) {
  if (editor.stale) {
    return (
      <div role="alert" className={clsx(styles.notice, 'fade-in')}>
        <span className={styles.noticeText}>{STALE_MESSAGE}</span>
        <Button size="sm" onClick={editor.reload}>
          Reload
        </Button>
      </div>
    );
  }

  const { problem } = editor;
  const graphProblem = problem && !problem.stepId && !problem.arrowId ? problem.message : null;
  const message = editor.error ?? graphProblem;
  if (!message) return null;

  return (
    <p role="alert" className={clsx(styles.notice, 'fade-in')}>
      {message}
    </p>
  );
}
