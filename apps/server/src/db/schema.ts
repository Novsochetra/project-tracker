import type {
  ActivityType,
  ActorKind,
  Priority,
  ReviewVerdict,
  StatusCategory,
} from '@tracker/shared';
import type { Kysely } from 'kysely';
import type { AuthTables } from './authTables';
import type { LabelTables } from './labelTables';
import type { PushTables } from './pushTables';
import type { QuestionTables } from './questionTables';
import type { WorkflowTables } from './workflowTables';

export interface ProjectRow {
  id: string;
  name: string;
  key: string;
  description: string;
  repo: string;
  instructions: string;
  color: string;
  nextNum: number;
  createdAt: number;
  updatedAt: number;
  // Null only on a tracker without an owner yet (services/lookups.ts).
  ownerId: string | null;
  hideName: number;
  // The person's order of their projects (PT-260); ties, such as every project before it, go by
  // created_at.
  position: number;
  // Raised by every save of the workflow, so two saves can't overwrite each other (0041).
  workflowVersion: number;
}

export interface StatusRow {
  id: string;
  projectId: string;
  name: string;
  category: StatusCategory;
  color: string;
  position: number;
  createdAt: number;
}

export interface TicketRow {
  id: string;
  projectId: string;
  num: number;
  statusId: string;
  rank: number;
  title: string;
  description: string;
  priority: Priority;
  assignee: string;
  due: string;
  createdAt: number;
  updatedAt: number;
  clientId: string | null;
  // The workflow step it is at; null for the first step of its status (0041). No foreign key, so
  // the code clears it when the step goes.
  stepId: string | null;
}

export interface ActivityRow {
  id: string;
  ticketId: string;
  type: ActivityType;
  actorKind: ActorKind;
  actorName: string;
  text: string;
  reviewVerdict: ReviewVerdict | null;
  reviewRating: number | null;
  createdAt: number;
  editedAt: number | null;
}

export interface AttachmentRow {
  id: string;
  ticketId: string | null;
  activityId: string | null;
  fileName: string;
  mimeType: string;
  size: number;
  width: number | null;
  height: number | null;
  storageKey: string;
  // Where it lists among its ticket's or comment's files (then by createdAt).
  position: number;
  createdAt: number;
  // Who uploaded it: a file on no ticket yet is only theirs.
  userId: string | null;
  // The API token that uploaded it, which alone may attach it while it is pending; null for the
  // person's session (0040).
  uploadedByTokenId: string | null;
}

export interface Database
  extends AuthTables, LabelTables, PushTables, QuestionTables, WorkflowTables {
  projects: ProjectRow;
  statuses: StatusRow;
  tickets: TicketRow;
  activities: ActivityRow;
  attachments: AttachmentRow;
}

export type Db = Kysely<Database>;
