import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProjectBoard, Workflow, WorkflowInput } from '@tracker/shared';
import { useApi } from '../context';
import { queryKeys } from '../queryKeys';
import { settleMutation } from '../refresh';
import type { TrackerMutation, TrackerQuery } from '../types';
import { boardQuery } from './projects';

// Only the workflow sheet and the ticket screen use these, so they stay out of the api barrel and
// the first load.

export interface SaveWorkflowVariables {
  projectKey: string;
  input: WorkflowInput;
}

export function useWorkflow(projectKey: string, enabled = true): TrackerQuery<Workflow> {
  const client = useApi();

  return useQuery({
    queryKey: queryKeys.workflow(projectKey),
    queryFn: () => client.getWorkflow(projectKey),
    enabled,
  });
}

// The editor starts its draft from these, so it reads them anew as it opens: a cached copy may be
// a version behind, and a save from it would only be refused as stale.
export function useFreshWorkflow(projectKey: string): TrackerQuery<Workflow> {
  const client = useApi();

  return useQuery({
    queryKey: queryKeys.workflow(projectKey),
    queryFn: () => client.getWorkflow(projectKey),
    refetchOnMount: 'always',
  });
}

export function useFreshBoard(projectKey: string): TrackerQuery<ProjectBoard> {
  return useQuery({ ...boardQuery(useApi(), projectKey), refetchOnMount: 'always' });
}

// Read since the editor opened, and not being read again right now.
export const isFresh = (query: TrackerQuery<unknown>): boolean =>
  query.isSuccess && query.isFetchedAfterMount && !query.isFetching;

// A save can take tickets off steps it removes, so the project and its tickets are read again.
export function useSaveWorkflow(): TrackerMutation<Workflow, SaveWorkflowVariables> {
  const client = useApi();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ projectKey, input }: SaveWorkflowVariables) =>
      client.saveWorkflow(projectKey, input),
    onSuccess: (workflow, { projectKey }) => {
      queryClient.setQueryData(queryKeys.workflow(projectKey), workflow);
    },
    onSettled: (_workflow, _error, variables) =>
      settleMutation(queryClient, variables, { withTickets: true }),
  });
}
