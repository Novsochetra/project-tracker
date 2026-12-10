import type { Workflow, WorkflowInput } from '@tracker/shared';
import { segment } from './asking';
import { SearchClient } from './searchClient';

// A project's workflow: anyone reads it, only a person saves it.
export class WorkflowClient extends SearchClient {
  getWorkflow = (projectKey: string) =>
    this.http.request<Workflow>('GET', `/api/projects/${segment(projectKey)}/workflow`);

  // Replaces the whole graph; 409 `stale` once `version` isn't the saved one any more.
  saveWorkflow = (projectKey: string, input: WorkflowInput) =>
    this.http.request<Workflow>('PUT', `/api/projects/${segment(projectKey)}/workflow`, {
      body: input,
    });
}
