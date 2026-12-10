import { ApiError } from '@tracker/client';
import { UNKNOWN_ROUTE_MESSAGE } from '@tracker/shared';
import type { TrackerApi } from '../src/client';

export const rejectWith = (status: number, code: string, message: string) => () =>
  Promise.reject(new ApiError(status, code, message));

// What a tracker from before workflows answers GET /projects/:key/workflow.
export const noWorkflowRoute = rejectWith(404, 'not_found', UNKNOWN_ROUTE_MESSAGE);

// A tracker older than workflows unless the test gives one, so tests of other things read no Step block.
export const fakeClient = (methods: Partial<TrackerApi>): TrackerApi =>
  ({ getWorkflow: noWorkflowRoute, ...methods }) as TrackerApi;

export const returns =
  <T>(value: T) =>
  (): Promise<T> =>
    Promise.resolve(value);

export const imageResponse = (bytes: number): Response =>
  new Response(new Uint8Array(bytes).fill(7), { headers: { 'content-type': 'image/png' } });
