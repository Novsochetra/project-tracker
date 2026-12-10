import { describe, expect, it } from 'vitest';
import { WORKFLOW_ACTION_LABELS, WORKFLOW_ACTIONS } from '../src/domain/workflow';
import { chooseArrow } from '../src/logic/workflowChoice';
import { movesSentence, workflowStepText } from '../src/logic/workflowText';
import { ARROWS, GRAPH, STEPS, arrow } from './workflowFixtures';

const ticket = (statusId: string, stepId: string | null = null) => ({
  key: 'MOB-1',
  statusId,
  stepId,
});

describe('WORKFLOW_ACTION_LABELS', () => {
  it('names every action', () => {
    expect(WORKFLOW_ACTIONS.map((action) => WORKFLOW_ACTION_LABELS[action])).toEqual([
      'Claim',
      'Submit',
      'Approve',
      'Request changes',
    ]);
  });
});

describe('chooseArrow', () => {
  it('takes the one arrow of the action leaving the ticket’s step', () => {
    const choice = chooseArrow({ ticket: ticket('in_progress'), graph: GRAPH, action: 'submit' });

    expect(choice).toEqual({ ok: true, arrow: ARROWS[1], from: STEPS[1], to: STEPS[3] });
  });

  it('refuses an action with no arrow and lists what the agent can do instead', () => {
    const choice = chooseArrow({ ticket: ticket('in_progress'), graph: GRAPH, action: 'approve' });

    expect(choice).toEqual({
      ok: false,
      refusal:
        'MOB-1 is at Write tests, which no approve arrow leaves. From there an agent can: ' +
        'submit → Need review (when the tests pass).',
    });
  });

  it('asks for `to` when several arrows of the action leave the step', () => {
    const choice = chooseArrow({
      ticket: ticket('in_review'),
      graph: GRAPH,
      action: 'request_changes',
    });

    expect(choice).toEqual({
      ok: false,
      refusal:
        'MOB-1 is at Need review, which 2 request changes arrows leave: name the step to go to ' +
        'with to. From there an agent can: approve → Reviewed; request changes → Write tests ' +
        '(when a test is missing); request changes → Implement (when the code is wrong).',
    });
  });

  it('takes the arrow to the step `to` names, in any case', () => {
    const choice = chooseArrow({
      ticket: ticket('in_review'),
      graph: GRAPH,
      action: 'request_changes',
      to: ' implement ',
    });

    expect(choice).toMatchObject({ ok: true, arrow: ARROWS[4], to: STEPS[2] });
  });

  it('refuses a `to` that no arrow of the action leads to', () => {
    const choice = chooseArrow({
      ticket: ticket('in_review'),
      graph: GRAPH,
      action: 'approve',
      to: 'Done',
    });

    expect(choice.ok).toBe(false);
    expect(!choice.ok && choice.refusal).toMatch(
      /^MOB-1 is at Need review, and no approve arrow leads from there to Done\. From there/,
    );
  });

  it("goes from the ticket's own step", () => {
    const choice = chooseArrow({
      ticket: ticket('in_progress', 'build'),
      graph: GRAPH,
      action: 'submit',
    });

    expect(choice).toEqual({
      ok: false,
      refusal:
        'MOB-1 is at Implement, which no submit arrow leaves. No arrow leads on from there, so ' +
        'only a person moves it on.',
    });
  });

  it('refuses a ticket whose status has no step', () => {
    expect(chooseArrow({ ticket: ticket('blocked'), graph: GRAPH, action: 'claim' })).toEqual({
      ok: false,
      refusal: 'MOB-1 is at no step of the workflow, so no arrow leads on from it.',
    });
  });
});

describe('movesSentence', () => {
  it('lists the moves from a step', () => {
    expect(movesSentence(GRAPH, 'todo')).toBe('From there an agent can: claim → Write tests.');
  });

  it('says the ticket stays for an arrow back to its own step', () => {
    const graph = { ...GRAPH, arrows: [arrow('build', 'submit', 'build')] };

    expect(movesSentence(graph, 'build')).toBe(
      'From there an agent can: submit → stays at Implement.',
    );
    expect(workflowStepText(STEPS[2]!, graph).at(-1)).toBe(
      '- submit_for_review → stays at Implement',
    );
    expect(
      chooseArrow({ ticket: ticket('in_progress', 'build'), graph, action: 'submit' }),
    ).toMatchObject({
      ok: true,
      from: STEPS[2],
      to: STEPS[2],
    });
  });
});

describe('workflowStepText', () => {
  it("gives the step's name, its instructions and the moves with the tool for each", () => {
    const review = { ...STEPS[3]!, instructions: '  Run the app on a phone.\n' };

    expect(workflowStepText(review, GRAPH)).toEqual([
      '## Step: Need review',
      'Run the app on a phone.',
      'Moves from here:',
      '- review_ticket with verdict approved → Reviewed',
      '- review_ticket with verdict changes_requested with to: "Write tests" → Write tests (when a test is missing)',
      '- review_ticket with verdict changes_requested with to: "Implement" → Implement (when the code is wrong)',
    ]);
  });

  it('says when no arrow leads on, and leaves out empty instructions', () => {
    expect(workflowStepText(STEPS[5]!, GRAPH, '###')).toEqual([
      '### Step: Done',
      'No arrow leads on from here: only a person moves this ticket on.',
    ]);
  });

  it('names the tool for claiming and submitting', () => {
    expect(workflowStepText(STEPS[0]!, GRAPH).at(-1)).toBe('- claim_ticket → Write tests');
    expect(workflowStepText(STEPS[1]!, GRAPH).at(-1)).toBe(
      '- submit_for_review → Need review (when the tests pass)',
    );
  });
});
