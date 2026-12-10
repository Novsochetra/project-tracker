import type { Status } from '@tracker/shared';
import { m } from 'motion/react';
import { useCallback } from 'react';
import { EASE_IOS } from '../../../gestures/animation';
import { usePrefersReducedMotion } from '../../../lib/media';
import { scrollParent } from '../../../lib/scrollParent';
import type { WorkflowEditor } from '../useWorkflowEditor';
import styles from './Phone.module.css';
import { StepList } from './StepList';
import { StepScreen } from './StepScreen';

interface WorkflowPhoneEditorProps {
  editor: WorkflowEditor;
  statuses: readonly Status[];
  openStepId: string | null;
  onOpenStep: (stepId: string | null) => void;
}

// A step pushes in from the right and the list comes back from the left, as a navigation stack's
// screens do; reduced motion fades them instead.
function useScreenMotion(pushed: boolean) {
  const reducedMotion = usePrefersReducedMotion();
  const from = pushed ? '40%' : '-30%';

  return {
    initial: reducedMotion ? { opacity: 0 } : { opacity: 0, x: from },
    animate: { opacity: 1, x: 0 },
    transition: { duration: 0.34, ease: EASE_IOS },
  };
}

export function WorkflowPhoneEditor({
  editor,
  statuses,
  openStepId,
  onOpenStep,
}: WorkflowPhoneEditorProps) {
  const step = editor.draft.steps.find((candidate) => candidate.id === openStepId);
  const motion = useScreenMotion(step !== undefined);
  // Each screen starts at its top, as a pushed or popped screen does.
  const toTop = useCallback((element: HTMLElement | null) => {
    const scroller = scrollParent(element);
    if (scroller) scroller.scrollTop = 0;
  }, []);

  return (
    <m.div ref={toTop} key={step?.id ?? 'list'} className={styles.screen} {...motion}>
      {step ? (
        <StepScreen
          editor={editor}
          statuses={statuses}
          step={step}
          onDeleted={() => onOpenStep(null)}
        />
      ) : (
        <StepList editor={editor} statuses={statuses} onOpenStep={onOpenStep} />
      )}
    </m.div>
  );
}
