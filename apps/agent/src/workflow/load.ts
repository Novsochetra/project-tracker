import { ApiError } from '@tracker/client';
import { UNKNOWN_ROUTE_MESSAGE, type Workflow } from '@tracker/shared';
import type { TrackerApi } from '../client';

// A tracker from before workflows has no such route; a project that is gone answers its own 404.
export const isMissingRoute = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 404 && error.message === UNKNOWN_ROUTE_MESSAGE;

// Null from a tracker older than workflows, so everything else still works with it.
export async function loadWorkflow(client: TrackerApi, project: string): Promise<Workflow | null> {
  try {
    return await client.getWorkflow(project);
  } catch (error) {
    if (isMissingRoute(error)) return null;
    throw error;
  }
}
