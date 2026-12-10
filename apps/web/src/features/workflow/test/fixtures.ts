import {
  defaultWorkflow,
  type Workflow,
  type WorkflowDraft,
  type WorkflowStep,
} from '@tracker/shared';
import { project, STATUS, statuses } from '../../../api/test/fixtures';

export { STATUS, statuses };

// The flow every project starts with: To do → claim → In progress → submit → Need review →
// approve → Reviewed, and request changes back to To do; Done stands alone.
export const startDraft = (): WorkflowDraft => defaultWorkflow(statuses);

export const stepIdOf = (statusId: string): string => `step-${statusId}`;

export function savedWorkflow(draft: WorkflowDraft = startDraft(), version = 3): Workflow {
  return {
    version,
    steps: draft.steps.map((step, position): WorkflowStep => ({
      ...step,
      projectId: project.id,
      position,
      createdAt: 1,
    })),
    arrows: draft.arrows.map((arrow, position) => ({ ...arrow, projectId: project.id, position })),
  };
}
