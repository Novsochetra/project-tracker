import { DEFAULT_STATUSES, type ProjectDetail } from '@tracker/shared';
import { describe, expect, it } from 'vitest';
import { DIALECTS, useTestServer } from '../helpers/server';

// Project templates were removed; a web app still cached from before them sends `template`.
describe.each(DIALECTS)('a client that still sends a project template (%s)', (dialect) => {
  const api = useTestServer(dialect);

  it('creates the project with the default statuses and no starter instructions', async () => {
    const created = await api.post<ProjectDetail>('/api/projects', {
      name: 'Garden blog',
      template: 'writing',
    });

    expect(created.status).toBe(201);
    expect(created.body.project.instructions).toBe('');
    expect(created.body.statuses.map((status) => status.name)).toEqual(
      DEFAULT_STATUSES.map((status) => status.name),
    );
  });
});
