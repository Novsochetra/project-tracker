import type { WorkflowStep } from '@tracker/shared';
import { describe, expect, it } from 'vitest';
import { ticketStepName } from './ticketStep';

const step = (id: string, statusId: string, name: string, position: number): WorkflowStep => ({
  id,
  projectId: 'p',
  statusId,
  name,
  instructions: '',
  x: 0,
  y: 0,
  position,
  createdAt: 1,
});

const steps = [
  step('code', 'progress', 'Write the code', 1),
  step('tests', 'progress', 'Write tests', 0),
  step('review', 'review', 'Need review', 2),
];

describe('ticketStepName', () => {
  it("names the ticket's own step when its status has more than one", () => {
    expect(ticketStepName({ statusId: 'progress', stepId: 'code' }, steps)).toBe('Write the code');
  });

  it('falls back to the first step of the status', () => {
    expect(ticketStepName({ statusId: 'progress', stepId: null }, steps)).toBe('Write tests');
    expect(ticketStepName({ statusId: 'progress', stepId: 'review' }, steps)).toBe('Write tests');
  });

  it('says nothing when the status has one step, or before the workflow loads', () => {
    expect(ticketStepName({ statusId: 'review', stepId: 'review' }, steps)).toBeNull();
    expect(ticketStepName({ statusId: 'progress' }, undefined)).toBeNull();
  });
});
