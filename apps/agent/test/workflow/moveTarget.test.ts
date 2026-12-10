import { describe, expect, it } from 'vitest';
import { moveTarget, stepTarget, targetName } from '../../src/workflow/moveTarget';
import { statuses } from '../fixtures';
import { defaultGraph, testsFirstGraph } from '../workflowFixtures';

const ids = ({ status, step }: ReturnType<typeof stepTarget>) => [status.id, step?.id ?? null];

describe('stepTarget', () => {
  it('finds a step by its name in any case, with its status', () => {
    expect(ids(stepTarget('  design REVIEW ', statuses(), testsFirstGraph()))).toEqual([
      's3',
      'step-design',
    ]);
  });

  it("takes a status's name for its first step", () => {
    expect(ids(stepTarget('in progress', statuses(), testsFirstGraph()))).toEqual([
      's2',
      'step-tests',
    ]);
    expect(ids(stepTarget('Need review', statuses(), defaultGraph()))).toEqual(['s3', 'step-s3']);
  });

  it('says so when a step is in a status the project no longer lists', () => {
    const graph = testsFirstGraph();
    const withoutReview = statuses().filter((status) => status.id !== 's3');
    expect(() => stepTarget('Design review', withoutReview, graph)).toThrow(
      'The step "Design review" is in a status the project no longer has: the workflow changed ' +
        'while the ticket was read. Try the move again.',
    );
  });

  it('lists the steps in board order when no step or status has the name', () => {
    expect(() => stepTarget('QA', statuses(), testsFirstGraph())).toThrow(
      'There is no step or status named "QA". Steps: "To do", "Write tests", "Need review", ' +
        '"Design review", "Reviewed", "Done". get_workflow shows them with their statuses.',
    );
  });

  it('takes a status name from a tracker older than workflows, and lists the statuses otherwise', () => {
    expect(ids(stepTarget('to DO', statuses(), null))).toEqual(['s1', null]);
    expect(() => stepTarget('Write tests', statuses(), null)).toThrow(
      'There is no status named "Write tests". Valid statuses:',
    );
  });
});

describe('moveTarget', () => {
  it('moves to a status alone as before, without reading a step', () => {
    expect(ids(moveTarget({ status: 'Need review' }, statuses(), null))).toEqual(['s3', null]);
  });

  it('takes a step with its status when they agree, and refuses when they do not', () => {
    const graph = testsFirstGraph();
    const request = { status: 'need review', step: 'Design review' };
    expect(ids(moveTarget(request, statuses(), graph))).toEqual(['s3', 'step-design']);
    expect(() => moveTarget({ status: 'To do', step: 'Design review' }, statuses(), graph)).toThrow(
      'The step "Design review" is in Need review, not To do. Pass the step alone.',
    );
  });

  it('needs a status or a step', () => {
    expect(() => moveTarget({}, statuses(), null)).toThrow(
      'Pass a status or a step to move the ticket to.',
    );
  });
});

describe('targetName', () => {
  it('names the step and its status, or only the status when they share the name', () => {
    const graph = testsFirstGraph();
    expect(targetName(stepTarget('design review', statuses(), graph))).toBe(
      'Design review (Need review)',
    );
    expect(targetName(stepTarget('need review', statuses(), graph))).toBe('Need review');
    expect(targetName(stepTarget('need review', statuses(), null))).toBe('Need review');
  });
});
