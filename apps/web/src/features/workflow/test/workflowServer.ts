import type { Workflow, WorkflowInput } from '@tracker/shared';
import { vi } from 'vitest';
import { makeBoard, project } from '../../../api/test/fixtures';
import { savedWorkflow } from './fixtures';

// A fake API that keeps the saved workflow, as the server does, raising the version on each save.
export function fakeWorkflowServer(initial: Workflow = savedWorkflow()) {
  let workflow = initial;

  return {
    getBoard: vi.fn(() => Promise.resolve(makeBoard())),
    getWorkflow: vi.fn(() => Promise.resolve(workflow)),
    saveWorkflow: vi.fn((_key: string, input: WorkflowInput) => {
      workflow = {
        version: input.version + 1,
        steps: input.steps.map((step, position) => ({
          ...step,
          instructions: step.instructions ?? '',
          projectId: project.id,
          position,
          createdAt: 1,
        })),
        arrows: input.arrows.map((arrow, position) => ({
          ...arrow,
          condition: arrow.condition ?? '',
          projectId: project.id,
          position,
        })),
      };

      return Promise.resolve(workflow);
    }),
    replace: (next: Workflow) => {
      workflow = next;
    },
  };
}
