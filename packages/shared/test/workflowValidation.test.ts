import { describe, expect, it } from 'vitest';
import { workflowInput } from '../src/api/schemas';
import {
  WORKFLOW_ARROWS_MAX,
  WORKFLOW_CONDITION_MAX,
  WORKFLOW_STEP_INSTRUCTIONS_MAX,
  WORKFLOW_STEP_NAME_MAX,
  WORKFLOW_STEPS_MAX,
  type WorkflowDraft,
  type WorkflowDraftArrow,
  type WorkflowDraftStep,
} from '../src/domain/workflow';
import { validateWorkflow } from '../src/logic/workflowValidation';
import { ARROWS, STATUSES, STEPS } from './workflowFixtures';

const draftStep = ({ id, statusId, name, instructions, x, y }: WorkflowDraftStep) => ({
  id,
  statusId,
  name,
  instructions,
  x,
  y,
});

const draftArrow = ({ id, fromStepId, toStepId, action, condition }: WorkflowDraftArrow) => ({
  id,
  fromStepId,
  toStepId,
  action,
  condition,
});

const DRAFT: WorkflowDraft = { steps: STEPS.map(draftStep), arrows: ARROWS.map(draftArrow) };

const withStep = (index: number, changes: Partial<WorkflowDraftStep>): WorkflowDraft => ({
  ...DRAFT,
  steps: DRAFT.steps.map((one, at) => (at === index ? { ...one, ...changes } : one)),
});

const withArrow = (arrow: Partial<WorkflowDraftArrow>): WorkflowDraft => ({
  ...DRAFT,
  arrows: [...DRAFT.arrows, { ...DRAFT.arrows[0]!, id: 'new', ...arrow }],
});

const problem = (draft: WorkflowDraft) => validateWorkflow(draft, STATUSES);

describe('validateWorkflow', () => {
  it('accepts a workflow within the rules', () => {
    expect(problem(DRAFT)).toBeNull();
    expect(problem({ steps: [], arrows: [] })).toBeNull();
  });

  it('keeps steps and arrows within their limits', () => {
    const steps = Array.from({ length: WORKFLOW_STEPS_MAX + 1 }, (_, index) => ({
      ...DRAFT.steps[0]!,
      id: `s${index}`,
      name: `Step ${index}`,
    }));
    const arrows = Array.from({ length: WORKFLOW_ARROWS_MAX + 1 }, (_, index) => ({
      ...DRAFT.arrows[0]!,
      id: `a${index}`,
    }));

    expect(problem({ steps, arrows: [] })).toEqual({
      message: 'A workflow can have up to 40 steps.',
    });
    expect(problem({ ...DRAFT, arrows })).toEqual({
      message: 'A workflow can have up to 120 arrows.',
    });
  });

  it('needs a name of up to 60 characters on every step, unique in any case', () => {
    expect(problem(withStep(1, { name: '   ' }))).toEqual({
      message: 'Give every step a name.',
      stepId: 'tests',
    });
    expect(problem(withStep(1, { name: 'x'.repeat(WORKFLOW_STEP_NAME_MAX) }))).toBeNull();
    expect(problem(withStep(1, { name: 'x'.repeat(WORKFLOW_STEP_NAME_MAX + 1) }))).toEqual({
      message: "A step's name can be up to 60 characters.",
      stepId: 'tests',
    });
    expect(problem(withStep(2, { name: ' WRITE tests ' }))).toEqual({
      message: 'Two steps are named WRITE tests: give each its own name.',
      stepId: 'build',
    });
  });

  it("needs each step's status to be one of the project's", () => {
    expect(problem(withStep(2, { statusId: 'elsewhere' }))).toEqual({
      message: "Implement has a status this project doesn't have: pick one of its statuses.",
      stepId: 'build',
    });
  });

  it('keeps instructions and conditions within their limits', () => {
    const long = 'x'.repeat(WORKFLOW_STEP_INSTRUCTIONS_MAX + 1);

    expect(problem(withStep(1, { instructions: long }))).toEqual({
      message: "A step's instructions can be up to 5,000 characters.",
      stepId: 'tests',
    });
    expect(problem(withArrow({ toStepId: 'build', condition: 'x'.repeat(201) }))).toEqual({
      message: `A condition can be up to ${WORKFLOW_CONDITION_MAX} characters.`,
      arrowId: 'new',
    });
  });

  it('refuses two steps or two arrows with one id', () => {
    expect(problem(withStep(2, { id: 'tests', name: 'Other' }))).toEqual({
      message: 'Two steps have the same id.',
      stepId: 'tests',
    });
    expect(problem(withArrow({ id: DRAFT.arrows[0]!.id, toStepId: 'build' }))).toEqual({
      message: 'Two arrows have the same id.',
      arrowId: DRAFT.arrows[0]!.id,
    });
  });

  it('refuses an arrow to a step that is not there', () => {
    expect(problem(withArrow({ toStepId: 'gone' }))).toEqual({
      message: "An arrow starts or ends at a step that isn't in the workflow.",
      arrowId: 'new',
    });
    expect(problem(withArrow({ fromStepId: 'gone' }))?.arrowId).toBe('new');
  });

  it('takes an arrow back to its own step, but not on a Done step', () => {
    expect(problem(withArrow({ toStepId: 'todo' }))).toBeNull();
    expect(problem(withArrow({ fromStepId: 'done', toStepId: 'done' }))).toEqual({
      message: 'No arrow can lead into Done: only a person moves a ticket to Done.',
      arrowId: 'new',
    });
  });

  it('refuses a second arrow of the same action between the same steps', () => {
    expect(problem(withArrow({ condition: 'again' }))).toEqual({
      message: 'Two claim arrows lead from To do to Write tests: keep one.',
      arrowId: 'new',
    });
    expect(problem(withArrow({ action: 'submit' }))).toBeNull();
  });

  it('refuses any arrow into or out of a Done step', () => {
    expect(
      problem(withArrow({ fromStepId: 'reviewed', action: 'approve', toStepId: 'done' })),
    ).toEqual({
      message: 'No arrow can lead into Done: only a person moves a ticket to Done.',
      arrowId: 'new',
    });
    expect(problem(withArrow({ fromStepId: 'done', action: 'claim', toStepId: 'todo' }))).toEqual({
      message: 'No arrow can lead out of Done: only a person takes a ticket out of Done.',
      arrowId: 'new',
    });
  });

  it('refuses an action the tracker lacks', () => {
    const moved = withArrow({ action: 'move' as WorkflowDraftArrow['action'] });

    expect(problem(moved)?.message).toBe('An arrow has an action the tracker lacks.');
  });
});

describe('workflowInput', () => {
  const body = { version: 3, ...DRAFT };

  it('takes a workflow, trimming its text and rounding its places', () => {
    const parsed = workflowInput.parse({
      ...body,
      steps: [{ ...DRAFT.steps[0], name: '  To do ', instructions: ' Plan. ', x: 10.6, y: -1.6 }],
      arrows: [{ ...DRAFT.arrows[0], condition: undefined }],
    });

    expect(parsed.steps[0]).toMatchObject({ name: 'To do', instructions: 'Plan.', x: 11, y: -2 });
    expect(parsed.arrows[0]?.condition).toBe('');
  });

  it('refuses what is over the limits, an unknown action and a bad version', () => {
    const tooMany = Array.from({ length: WORKFLOW_STEPS_MAX + 1 }, () => DRAFT.steps[0]);
    const refused = [
      { ...body, steps: tooMany },
      { ...body, version: -1 },
      { ...body, version: 1.5 },
      { ...body, arrows: [{ ...DRAFT.arrows[0], action: 'move' }] },
      { ...body, steps: [{ ...DRAFT.steps[0], id: 'x'.repeat(65) }] },
      { ...body, steps: [{ ...DRAFT.steps[0], x: 2_000_000 }] },
      { ...body, steps: [{ ...DRAFT.steps[0], name: 'x'.repeat(61) }] },
    ];

    for (const input of refused) expect(workflowInput.safeParse(input).success).toBe(false);
    expect(workflowInput.safeParse({ ...body, steps: tooMany }).error?.issues[0]?.message).toBe(
      'A workflow can have up to 40 steps.',
    );
  });
});
