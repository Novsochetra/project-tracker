import type {
  AcceptInviteInput,
  Activity,
  ChangePasswordInput,
  ApiToken,
  Attachment,
  CheckInviteInput,
  CheckResetLinkInput,
  ClaimTicketInput,
  CreateApiTokenInput,
  CreatedApiToken,
  CreatedInvite,
  CreatedResetLink,
  CreateCommentInput,
  CreateProjectInput,
  CreateStatusInput,
  CreatedTicket,
  CreateTicketInput,
  ExpectedComment,
  ExpectedFields,
  Invite,
  InvitedUser,
  ListTicketsQuery,
  LoginInput,
  MoveTicketInput,
  Project,
  ProjectBoard,
  ProjectDetail,
  ProjectSummary,
  PushKey,
  PushSubscriptionInput,
  ResetLinkCheck,
  ResetPasswordInput,
  ReviewInput,
  ServerMeta,
  SessionState,
  Status,
  SubmitWorkInput,
  Ticket,
  TicketDetail,
  TicketListItem,
  TicketMoves,
  TicketPlaceInput,
  TicketsAcrossProjects,
  UpdateCommentInput,
  UpdateProjectInput,
  UpdateStatusInput,
  UpdateTicketInput,
} from '@tracker/shared';
import { segment } from './asking';
import type { ReadOptions } from './http';
import type { UploadOptions } from './upload';
import { WorkflowClient } from './workflowClient';

const attachmentFilePath = (attachmentId: string): string =>
  `/api/attachments/${segment(attachmentId)}/file`;

const listQuery = (query: ListTicketsQuery) => ({
  status: query.status,
  category: query.category,
  q: query.q,
  label: query.label,
});

export class TrackerClient extends WorkflowClient {
  listProjects = () => this.http.request<ProjectSummary[]>('GET', '/api/projects');

  createProject = (input: CreateProjectInput) =>
    this.http.request<ProjectDetail>('POST', '/api/projects', { body: input });

  reorderProjects = (ids: string[]) =>
    this.http.request<ProjectSummary[]>('PUT', '/api/projects/order', { body: { ids } });

  getProject = (key: string) =>
    this.http.request<ProjectDetail>('GET', `/api/projects/${segment(key)}`);

  updateProject = (key: string, input: UpdateProjectInput) =>
    this.http.request<Project>('PATCH', `/api/projects/${segment(key)}`, { body: input });

  deleteProject = (key: string) =>
    this.http.request<void>('DELETE', `/api/projects/${segment(key)}`);

  getBoard = (key: string) =>
    this.http.request<ProjectBoard>('GET', `/api/projects/${segment(key)}/board`);

  createStatus = (projectKey: string, input: CreateStatusInput) =>
    this.http.request<Status>('POST', `/api/projects/${segment(projectKey)}/statuses`, {
      body: input,
    });

  updateStatus = (statusId: string, input: UpdateStatusInput) =>
    this.http.request<Status>('PATCH', `/api/statuses/${segment(statusId)}`, { body: input });

  reorderStatuses = (projectKey: string, ids: string[]) =>
    this.http.request<Status[]>('PUT', `/api/projects/${segment(projectKey)}/statuses/order`, {
      body: { ids },
    });

  deleteStatus = (statusId: string, moveTo?: string) =>
    this.http.request<void>('DELETE', `/api/statuses/${segment(statusId)}`, { query: { moveTo } });

  listTickets = (projectKey: string, query: ListTicketsQuery = {}, read: ReadOptions = {}) =>
    this.http.request<TicketListItem[]>('GET', `/api/projects/${segment(projectKey)}/tickets`, {
      query: listQuery(query),
      fresh: read.fresh,
    });

  listAllTickets = (query: ListTicketsQuery = {}) =>
    this.http.request<TicketsAcrossProjects>('GET', '/api/tickets', { query: listQuery(query) });

  createTicket = (projectKey: string, input: CreateTicketInput) =>
    this.http.request<CreatedTicket>('POST', `/api/projects/${segment(projectKey)}/tickets`, {
      body: input,
    });

  getTicket = (ticketKey: string, read: ReadOptions = {}) =>
    this.http.request<TicketDetail>('GET', `/api/tickets/${segment(ticketKey)}`, {
      fresh: read.fresh,
    });

  // `expected`: the text each field was typed over, so the tracker refuses a save that lands after
  // a newer one (409 `stale`).
  updateTicket = (ticketKey: string, input: UpdateTicketInput, expected?: ExpectedFields) =>
    this.http.request<Ticket>('PATCH', `/api/tickets/${segment(ticketKey)}`, {
      body: expected ? { ...input, expected } : input,
    });

  moveTicket = (ticketKey: string, input: MoveTicketInput) =>
    this.http.request<Ticket>('POST', `/api/tickets/${segment(ticketKey)}/move`, { body: input });

  moveToDone = (keys: string[]) =>
    this.http.request<TicketMoves>('POST', '/api/tickets/done', { body: { keys } });

  undoMoveToDone = (tickets: TicketPlaceInput[]) =>
    this.http.request<TicketMoves>('POST', '/api/tickets/done/undo', { body: { tickets } });

  deleteTicket = (ticketKey: string) =>
    this.http.request<void>('DELETE', `/api/tickets/${segment(ticketKey)}`);

  addComment = (ticketKey: string, input: CreateCommentInput) =>
    this.http.request<Activity>('POST', `/api/tickets/${segment(ticketKey)}/comments`, {
      body: input,
    });

  // `expected`: the text the edit was typed over, as for updateTicket.
  updateComment = (activityId: string, input: UpdateCommentInput, expected?: ExpectedComment) =>
    this.http.request<Activity>('PATCH', `/api/activity/${segment(activityId)}`, {
      body: expected ? { ...input, expected } : input,
    });

  deleteActivity = (activityId: string) =>
    this.http.request<void>('DELETE', `/api/activity/${segment(activityId)}`);

  uploadAttachment = (
    file: Blob,
    fileName: string,
    ticketKey?: string,
    options: UploadOptions = {},
  ) =>
    this.http.upload<Attachment>(
      '/api/attachments',
      { blob: file, name: fileName, query: { ticketKey } },
      options,
    );

  deleteAttachment = (attachmentId: string) =>
    this.http.request<void>('DELETE', `/api/attachments/${segment(attachmentId)}`);

  fetchAttachment = (attachmentId: string, options: { signal?: AbortSignal } = {}) =>
    this.http.raw(attachmentFilePath(attachmentId), options);

  fetchAttachmentText = async (attachmentId: string) =>
    (await this.fetchAttachment(attachmentId)).text();

  attachmentFileUrl = (attachmentId: string) => this.http.url(attachmentFilePath(attachmentId));

  claimNext = (projectKey: string) =>
    this.http.request<TicketDetail | null>('POST', `/api/projects/${segment(projectKey)}/claim`, {
      allowEmpty: true,
    });

  // `to`: the step to go to, when several claim arrows leave the ticket's step.
  claimTicket = (ticketKey: string, input?: ClaimTicketInput) =>
    this.http.request<TicketDetail>('POST', `/api/tickets/${segment(ticketKey)}/claim`, {
      body: input,
    });

  submitForReview = (ticketKey: string, input: SubmitWorkInput) =>
    this.http.request<TicketDetail>('POST', `/api/tickets/${segment(ticketKey)}/submit`, {
      body: input,
    });

  reviewTicket = (ticketKey: string, input: ReviewInput) =>
    this.http.request<TicketDetail>('POST', `/api/tickets/${segment(ticketKey)}/review`, {
      body: input,
    });

  listPeople = () => this.http.request<string[]>('GET', '/api/people');

  getMeta = () => this.http.request<ServerMeta>('GET', '/api/meta');

  // Fresh, so an answer the web app's service worker saved earlier can't stand in for the tracker.
  checkHealth = ({ signal }: { signal?: AbortSignal } = {}) =>
    this.http.request<{ ok: boolean }>('GET', '/api/health', { fresh: true, signal });

  getSession = () => this.http.request<SessionState>('GET', '/api/session');

  login = (input: LoginInput) =>
    this.http.request<SessionState>('POST', '/api/session', { body: input });

  logout = () => this.http.request<SessionState>('DELETE', '/api/session');

  // Ends every session of the owner, this one too. API tokens keep working.
  signOutEverywhere = () => this.http.request<SessionState>('DELETE', '/api/sessions');

  listApiTokens = () => this.http.request<ApiToken[]>('GET', '/api/tokens');

  createApiToken = (input: CreateApiTokenInput) =>
    this.http.request<CreatedApiToken>('POST', '/api/tokens', { body: input });

  revokeApiToken = (id: string) => this.http.request<void>('DELETE', `/api/tokens/${segment(id)}`);

  listInvites = () => this.http.request<Invite[]>('GET', '/api/invites');

  createInvite = () => this.http.request<CreatedInvite>('POST', '/api/invites');

  revokeInvite = (id: string) => this.http.request<void>('DELETE', `/api/invites/${segment(id)}`);

  checkInvite = (input: CheckInviteInput) =>
    this.http.request<{ expiresAt: number }>('POST', '/api/invites/check', { body: input });

  acceptInvite = (input: AcceptInviteInput) =>
    this.http.request<SessionState>('POST', '/api/invites/accept', { body: input });

  changePassword = (input: ChangePasswordInput) =>
    this.http.request<void>('POST', '/api/password', { body: input });

  listInvitedUsers = () => this.http.request<InvitedUser[]>('GET', '/api/users');

  makeResetLink = (userId: string) =>
    this.http.request<CreatedResetLink>('POST', `/api/users/${segment(userId)}/reset-link`);

  cancelResetLink = (userId: string) =>
    this.http.request<void>('DELETE', `/api/users/${segment(userId)}/reset-link`);

  checkResetLink = (input: CheckResetLinkInput) =>
    this.http.request<ResetLinkCheck>('POST', '/api/password-resets/check', { body: input });

  resetPassword = (input: ResetPasswordInput) =>
    this.http.request<void>('POST', '/api/password-resets/use', { body: input });

  getPushKey = () => this.http.request<PushKey>('GET', '/api/push/key');

  savePushSubscription = (input: PushSubscriptionInput) =>
    this.http.request<void>('PUT', '/api/push/subscription', { body: input });

  removePushSubscription = (endpoint: string) =>
    this.http.request<void>('DELETE', '/api/push/subscription', { body: { endpoint } });

  eventsUrl = () => this.http.url('/api/events');
}
