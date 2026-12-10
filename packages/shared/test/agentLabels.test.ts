import { describe, expect, it } from 'vitest';
import { createTicketInput, updateTicketInput } from '../src/api/schemas';
import { AGENT_LABELS_MAX } from '../src/domain/label';
import {
  AGENT_LABELS_FULL,
  agentsMayMakeLabel,
  labelsMadeByAgents,
  personOnlyLabelFields,
} from '../src/logic/agentLabels';

const made = (count: number, createdByAgent: string) =>
  Array.from({ length: count }, () => ({ createdByAgent }));

describe('labels agents make', () => {
  it('count only the ones an agent made', () => {
    expect(labelsMadeByAgents([...made(3, 'Claude'), ...made(2, ''), ...made(1, 'Bot')])).toBe(4);
  });

  it(`stop at ${AGENT_LABELS_MAX}, whatever the person made`, () => {
    expect(agentsMayMakeLabel(made(AGENT_LABELS_MAX - 1, 'Claude'))).toBe(true);
    expect(agentsMayMakeLabel([...made(AGENT_LABELS_MAX - 1, 'Claude'), ...made(20, '')])).toBe(
      true,
    );
    expect(agentsMayMakeLabel(made(AGENT_LABELS_MAX, 'Claude'))).toBe(false);
  });

  it('tell the agent to ask the person once full', () => {
    expect(AGENT_LABELS_FULL).toContain(`${AGENT_LABELS_MAX} labels`);
    expect(AGENT_LABELS_FULL).toContain('Ask the person');
  });

  it('name the person’s fields a create body carries, empty ones too', () => {
    expect(personOnlyLabelFields({ name: 'v1.4' })).toEqual([]);
    expect(personOnlyLabelFields({ name: 'v1.4', instructions: '', color: '#B42318' })).toEqual([
      'color',
      'instructions',
    ]);
    expect(personOnlyLabelFields({ name: 'v1.4', template: null })).toEqual(['template']);
    expect(personOnlyLabelFields(null)).toEqual([]);
    expect(personOnlyLabelFields('{"color":"#B42318"}')).toEqual([]);
  });

  it('are named on a ticket with the label rules: trimmed, up to 40 characters, 10 at most', () => {
    expect(createTicketInput.parse({ title: 'x', newLabels: [' v1.4 '] }).newLabels).toEqual([
      'v1.4',
    ]);
    expect(createTicketInput.safeParse({ title: 'x', newLabels: ['x'.repeat(41)] }).success).toBe(
      false,
    );
    const eleven = Array.from({ length: 11 }, (_, index) => `L${index}`);
    expect(updateTicketInput.safeParse({ newLabels: eleven }).success).toBe(false);
    expect(updateTicketInput.parse({}).newLabels).toBeUndefined();
  });
});
