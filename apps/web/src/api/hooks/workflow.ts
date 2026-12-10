import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Workflow, WorkflowInput } from '@tracker/shared';
import { useApi } from '../context';
import { queryKeys } from '../queryKeys';
import { settleMutation } from '../refresh';
import type { TrackerMutation, TrackerQuery } from '../types';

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
