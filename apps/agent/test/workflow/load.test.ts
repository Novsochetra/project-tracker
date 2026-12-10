import { describe, expect, it, vi } from 'vitest';
import { loadWorkflow } from '../../src/workflow/load';
import { fakeClient, rejectWith, returns } from '../fakeClient';
import { defaultGraph } from '../workflowFixtures';

describe('loadWorkflow', () => {
  it("reads the project's workflow", async () => {
    const getWorkflow = vi.fn(returns(defaultGraph()));
    expect(await loadWorkflow(fakeClient({ getWorkflow }), 'MOB')).toEqual(defaultGraph());
    expect(getWorkflow).toHaveBeenCalledWith('MOB');
  });

  it('gives null from a tracker that has no workflow route', async () => {
    expect(await loadWorkflow(fakeClient({}), 'MOB')).toBeNull();
  });

  it("passes on any other error, such as a project that isn't there", async () => {
    const getWorkflow = rejectWith(404, 'not_found', 'Project NOPE was not found.');
    await expect(loadWorkflow(fakeClient({ getWorkflow }), 'NOPE')).rejects.toThrow(
      'Project NOPE was not found.',
    );
  });
});
