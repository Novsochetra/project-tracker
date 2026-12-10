import { describe, expect, it } from 'vitest';
import { isReviewable, reviewableTickets } from '../../src/workflow/reviewable';
import { statuses, ticket } from '../fixtures';
import { defaultGraph, testsFirstGraph } from '../workflowFixtures';

const tickets = () => [
  ticket({ key: 'MOB-1', statusId: 's1' }),
  ticket({ key: 'MOB-2', statusId: 's2', stepId: 'step-tests' }),
  ticket({ key: 'MOB-3', statusId: 's3', stepId: null }),
  ticket({ key: 'MOB-4', statusId: 's3', stepId: 'step-design' }),
  ticket({ key: 'MOB-5', statusId: 's4' }),
];

const keys = (list: readonly { key: string }[]) => list.map((each) => each.key);

describe('reviewableTickets', () => {
  it('keeps the tickets whose step an approve or request-changes arrow leaves', () => {
    expect(keys(reviewableTickets(tickets(), testsFirstGraph(), statuses()))).toEqual([
      'MOB-3',
      'MOB-4',
    ]);
    expect(keys(reviewableTickets(tickets(), defaultGraph(), statuses()))).toEqual([
      'MOB-3',
      'MOB-4',
    ]);
  });

  it('keeps the in_review tickets on a tracker older than workflows', () => {
    expect(keys(reviewableTickets(tickets(), null, statuses()))).toEqual(['MOB-3', 'MOB-4']);
  });

  it('counts a request-changes arrow alone, and nothing for a step another status took', () => {
    const graph = testsFirstGraph();
    graph.arrows = graph.arrows.filter((arrow) => arrow.action !== 'approve');
    expect(isReviewable(ticket({ statusId: 's3' }), graph)).toBe(true);
    expect(isReviewable(ticket({ statusId: 's3', stepId: 'step-design' }), graph)).toBe(false);
    expect(isReviewable(ticket({ statusId: 'gone' }), graph)).toBe(false);
  });
});
