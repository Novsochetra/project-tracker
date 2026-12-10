import { describe, expect, it } from 'vitest';
import type { Priority } from '../src/domain/priority';
import { pickNextBy } from '../src/logic/workflow';
import { canClaimFrom, chooseClaim, pickNextClaimable } from '../src/logic/workflowClaim';
import { arrow, ARROWS, GRAPH, STATUSES, STEPS } from './workflowFixtures';

const ticket = (statusId: string, stepId: string | null = null) => ({
  key: 'MOB-1',
  statusId,
  stepId,
});

// To do has two claim arrows: to Write tests first, then to Implement.
const TWO_CLAIMS = {
  steps: STEPS,
  arrows: [...ARROWS, arrow('todo', 'claim', 'build', { position: 5 })],
};

describe('chooseClaim', () => {
  it('moves along the claim arrow that leaves the ticket’s step', () => {
    const choice = chooseClaim({ ticket: ticket('todo'), graph: GRAPH });

    expect(choice).toEqual({ ok: true, arrow: ARROWS[0], from: STEPS[0], to: STEPS[1] });
  });

  it('resumes at a step a claim arrow leads to, taking no arrow', () => {
    const choice = chooseClaim({ ticket: ticket('in_progress', 'tests'), graph: GRAPH });

    expect(choice).toEqual({ ok: true, arrow: null, from: STEPS[1], to: STEPS[1] });
    expect(
      chooseClaim({ ticket: ticket('in_progress'), graph: GRAPH, to: 'write TESTS' }),
    ).toMatchObject({ ok: true, to: STEPS[1] });
  });

  it('refuses a step that no claim arrow leaves or leads to', () => {
    const choice = chooseClaim({ ticket: ticket('in_progress', 'build'), graph: GRAPH });

    expect(choice).toEqual({
      ok: false,
      refusal:
        'MOB-1 is at Implement, which no claim arrow leaves. No arrow leads on from there, so ' +
        'only a person moves it on.',
    });
    expect(chooseClaim({ ticket: ticket('in_review'), graph: GRAPH })).toMatchObject({
      ok: false,
      refusal: expect.stringMatching(/^MOB-1 is at Need review, which no claim arrow leaves\./),
    });
  });

  it('refuses a resume that names another step', () => {
    const choice = chooseClaim({ ticket: ticket('in_progress'), graph: GRAPH, to: 'Implement' });

    expect(choice).toMatchObject({
      ok: false,
      refusal: expect.stringContaining('no claim arrow leads from there to Implement'),
    });
  });

  it('asks for `to` among several claim arrows, and takes the one named', () => {
    expect(chooseClaim({ ticket: ticket('todo'), graph: TWO_CLAIMS })).toMatchObject({
      ok: false,
      refusal: expect.stringContaining('which 2 claim arrows leave: name the step to go to'),
    });
    expect(
      chooseClaim({ ticket: ticket('todo'), graph: TWO_CLAIMS, to: 'Implement' }),
    ).toMatchObject({ ok: true, to: STEPS[2] });
  });

  it('takes the first claim arrow by position when asked to', () => {
    const choice = chooseClaim({ ticket: ticket('todo'), graph: TWO_CLAIMS, first: true });

    expect(choice).toMatchObject({ ok: true, arrow: ARROWS[0], to: STEPS[1] });
  });

  it('refuses a ticket whose status has no step', () => {
    expect(chooseClaim({ ticket: ticket('gone'), graph: GRAPH })).toEqual({
      ok: false,
      refusal: 'MOB-1 is at no step of the workflow, so no arrow leads on from it.',
    });
  });
});

describe('canClaimFrom', () => {
  it('holds only where a claim arrow leaves the ticket’s step', () => {
    expect(canClaimFrom(ticket('todo'), GRAPH)).toBe(true);
    expect(canClaimFrom(ticket('in_progress'), GRAPH)).toBe(false);
    expect(canClaimFrom(ticket('in_review'), GRAPH)).toBe(false);
    expect(canClaimFrom(ticket('gone'), GRAPH)).toBe(false);
  });
});

const item = (num: number, statusId: string, priority: Priority, rank = 0) => ({
  id: `MOB-${num}`,
  num,
  statusId,
  stepId: null,
  priority,
  rank,
});

describe('pickNextClaimable', () => {
  it('picks from claimable steps by priority, then order, then number', () => {
    const tickets = [
      item(1, 'todo', 'low'),
      item(2, 'in_progress', 'high'),
      item(3, 'todo', 'high', 20),
      item(4, 'todo', 'high', 10),
      item(5, 'todo', 'high', 10),
    ];

    expect(pickNextClaimable(tickets, GRAPH)?.id).toBe('MOB-4');
  });

  it('follows the graph rather than the category', () => {
    const fromReview = { steps: STEPS, arrows: [arrow('review', 'claim', 'build')] };
    const tickets = [item(1, 'todo', 'high'), item(2, 'in_review', 'low')];

    expect(pickNextClaimable(tickets, fromReview)?.id).toBe('MOB-2');
    expect(pickNextClaimable([item(1, 'in_progress', 'high')], GRAPH)).toBeNull();
  });
});

describe('a claim arrow out of Done', () => {
  const OUT_OF_DONE = { steps: STEPS, arrows: [...ARROWS, arrow('done', 'claim', 'tests')] };

  it('never makes a Done ticket claimable', () => {
    expect(canClaimFrom(ticket('done'), OUT_OF_DONE, STATUSES)).toBe(false);
    expect(pickNextClaimable([item(1, 'done', 'high')], OUT_OF_DONE, STATUSES)).toBeNull();
    expect(pickNextClaimable([item(1, 'done', 'high')], OUT_OF_DONE)?.id).toBe('MOB-1');
  });
});

describe('pickNextBy', () => {
  it('orders the ready tickets as pickNextTicket does', () => {
    const tickets = [item(1, 'a', 'medium'), item(2, 'b', 'high'), item(3, 'a', 'high')];

    expect(pickNextBy(tickets, (ticket) => ticket.statusId === 'a')?.id).toBe('MOB-3');
    expect(pickNextBy(tickets, () => false)).toBeNull();
  });
});

describe('claim arrows from a step to itself', () => {
  const STAYS = { steps: STEPS, arrows: [...ARROWS, arrow('tests', 'claim', 'tests')] };

  it('claim the ticket where it is', () => {
    const choice = chooseClaim({ ticket: ticket('in_progress'), graph: STAYS });

    expect(choice).toMatchObject({ ok: true, from: STEPS[1], to: STEPS[1] });
  });

  it('are not what claim_next_ticket takes', () => {
    expect(canClaimFrom(ticket('in_progress'), STAYS)).toBe(false);
    expect(pickNextClaimable([item(1, 'in_progress', 'high')], STAYS)).toBeNull();
  });
});
