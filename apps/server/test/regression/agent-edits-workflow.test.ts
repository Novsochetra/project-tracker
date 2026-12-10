import type { ErrorBody, Workflow } from '@tracker/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { addUser, caller, type Caller } from '../helpers/callers';
import { agent } from '../helpers/fixtures';
import { DIALECTS, useTestServer } from '../helpers/server';
import { draftOf } from '../helpers/workflow';

const REFUSED = {
  error: { code: 'forbidden', message: "Only a person changes a project's workflow." },
};

// A step's instructions go into every ticket an agent reads and the arrows decide where agents may
// take a ticket, so an agent, or a prompt hidden in a ticket, must not save a workflow: it could
// tell later agents what to do or draw itself a way around review.
describe.each(DIALECTS)('regression: an agent saves a workflow (%s)', (dialect) => {
  const api = useTestServer(dialect);
  let person: Caller;
  let tokenAgent: Caller;

  const read = async () =>
    (await person<Workflow>('GET', '/api/projects/MOB/workflow')).body satisfies Workflow;

  beforeEach(async () => {
    const owner = await addUser(api.db, 'owner@example.com', Date.now());
    person = caller(() => api.app, owner.person);
    tokenAgent = caller(() => api.app, owner.agent);
    await person('POST', '/api/projects', { name: 'Mobile', key: 'MOB' });
  });

  it('answers 403 to an agent token before the body or the project is read', async () => {
    const before = await read();
    const skipReview = { ...draftOf(before), arrows: [] };
    const attempts: [string, unknown][] = [
      ['/api/projects/MOB/workflow', skipReview],
      ['/api/projects/MOB/workflow', { version: 'any', steps: 7 }],
      ['/api/projects/MOB/workflow', undefined],
      ['/api/projects/NOPE/workflow', skipReview],
    ];
    for (const [path, body] of attempts) {
      expect(await tokenAgent<ErrorBody>('PUT', path, body), path).toEqual({
        status: 403,
        body: REFUSED,
      });
    }

    expect(await read()).toEqual(before);
  });

  it('refuses an agent named by headers on a tracker without an owner too', async () => {
    await api.db.deleteFrom('users').execute();
    const answer = await api.put<ErrorBody>(
      '/api/projects/MOB/workflow',
      { steps: 'x' },
      {
        actor: agent(),
      },
    );

    expect(answer).toMatchObject({ status: 403, body: REFUSED });
  });

  it('still lets the agent read the workflow, and the person save it', async () => {
    const seen = await tokenAgent<Workflow>('GET', '/api/projects/MOB/workflow');
    expect(seen.status).toBe(200);

    const saved = await person<Workflow>('PUT', '/api/projects/MOB/workflow', draftOf(seen.body));
    expect(saved.status).toBe(200);
    expect(saved.body.version).toBe(1);
  });
});
