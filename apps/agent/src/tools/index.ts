import { addComment } from './addComment';
import { askPerson } from './askPerson';
import { attachFile } from './attachFile';
import { claimNextTicket } from './claimNextTicket';
import { claimTicket } from './claimTicket';
import { createLabel } from './createLabel';
import { createTicket } from './createTicket';
import { getTicket } from './getTicket';
import { getWorkflow } from './getWorkflow';
import { listProjects } from './listProjects';
import { listStatuses } from './listStatuses';
import { listTickets } from './listTickets';
import { moveTicket } from './moveTicket';
import { reviewTicket } from './reviewTicket';
import { submitForReview } from './submitForReview';
import type { Tool } from './tool';
import { updateTicket } from './updateTicket';

export const TOOLS: readonly Tool[] = [
  listProjects,
  listStatuses,
  getWorkflow,
  listTickets,
  getTicket,
  createTicket,
  updateTicket,
  createLabel,
  moveTicket,
  addComment,
  attachFile,
  claimNextTicket,
  claimTicket,
  submitForReview,
  reviewTicket,
  askPerson,
];
