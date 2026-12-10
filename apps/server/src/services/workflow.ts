import {
  chooseArrow,
  chooseClaim,
  pickNextClaimable,
  resolveStatus,
  type Actor,
  type ClaimRequest,
  type claimTicketInput,
  type reviewInput,
  type StatusCategory,
  type submitWorkInput,
  type TicketDetail,
} from '@tracker/shared';
import type { z } from 'zod';
import type { Db, StatusRow } from '../db/schema';
import { conflict } from '../errors';
import { listStatusRows } from '../repositories/statuses';
import { listTicketRows } from '../repositories/tickets';
import { inTransaction, notify, type UserContext } from './context';
import { assertMaySubmit } from './doneTickets';
import { requireProject, ticketKeyOf, type TicketScope } from './lookups';
import { WORKFLOW_VERBS } from './statusEvents';
import { pushToUser } from './push';
import { readyPush } from './reviewPush';
import { getTicketDetailById } from './ticketQueries';
import { writeTicket, type WrittenTicket } from './ticketWrites';
import {
  followChoice,
  loadWorkflowGraph,
  moveToStep,
  requireWorkflowScope,
  ticketAt,
  workflowScopeOf,
  type WorkflowScope,
} from './workflowArrows';

type ClaimValues = z.output<typeof claimTicketInput>;
type SubmitValues = z.output<typeof submitWorkInput>;
type ReviewValues = z.output<typeof reviewInput>;

const CLAIMABLE: ReadonlySet<StatusCategory> = new Set(['todo', 'in_progress']);

async function finishDetail(ctx: UserContext, written: WrittenTicket): Promise<TicketDetail> {
  notify(ctx, written.ticket.projectId, written.ticket.id);

  return getTicketDetailById(ctx.db, ctx.scope, written.ticket.id);
}

// Where a person's claim went before workflows: To do moves to In progress, In progress stays.
function personClaimTarget(scope: TicketScope): StatusRow {
  if (!CLAIMABLE.has(scope.status.category)) {
    throw conflict(`${ticketKeyOf(scope)} is in ${scope.status.name} and can't be claimed.`);
  }

  return scope.status.category === 'todo'
    ? resolveStatus(scope.statuses, 'in_progress')
    : scope.status;
}

async function claimInScope(
  trx: Db,
  ctx: UserContext,
  actor: Actor,
  { scope, request }: { scope: WorkflowScope; request: Pick<ClaimRequest, 'to' | 'first'> },
): Promise<WrittenTicket> {
  const choice = chooseClaim({ ticket: ticketAt(scope), graph: scope.graph, ...request });
  const target = followChoice(actor, scope, {
    choice,
    to: request.to,
    personTarget: () => personClaimTarget(scope),
  });
  const plan = await moveToStep(trx, actor, scope, { target, verb: WORKFLOW_VERBS.claim });
  const takesOver = actor.kind === 'agent' && !scope.ticket.assignee;

  return writeTicket(trx, ctx.now, {
    ticket: scope.ticket,
    actor,
    changes: { ...plan.changes, ...(takesOver ? { assignee: actor.name } : {}) },
    entries: plan.entries,
    guardStatus: true,
  });
}

export async function claimTicket(
  ctx: UserContext,
  actor: Actor,
  key: string,
  input: ClaimValues = {},
): Promise<TicketDetail> {
  const written = await inTransaction(ctx, async (trx) => {
    const scope = await requireWorkflowScope(trx, ctx.scope, key);

    return claimInScope(trx, ctx, actor, { scope, request: input });
  });

  return finishDetail(ctx, written);
}

// Takes the first claim arrow by position: the agent asked for any ticket, not a step.
export async function claimNext(
  ctx: UserContext,
  actor: Actor,
  projectKey: string,
): Promise<TicketDetail | null> {
  const written = await inTransaction(ctx, async (trx) => {
    const project = await requireProject(trx, ctx.scope, projectKey);
    const tickets = await listTicketRows(trx, project.id);
    const statuses = await listStatusRows(trx, project.id);
    const graph = await loadWorkflowGraph(trx, project.id);
    const ticket = pickNextClaimable(tickets, graph, statuses);
    if (!ticket) return null;

    const scope = workflowScopeOf({ ticket, project }, statuses, graph);

    return claimInScope(trx, ctx, actor, { scope, request: { first: true } });
  });

  return written ? finishDetail(ctx, written) : null;
}

export const submittedReport = (key: string, input: SubmitValues): string =>
  [
    `TICKET: ${key}`,
    'STATUS: done',
    `SUMMARY: ${input.summary}`,
    `FILES: ${input.files.trim() || 'none'}`,
    // Only when given, so a submission without attached results reads as before.
    ...(input.output.trim() ? [`OUTPUT: ${input.output.trim()}`] : []),
    `NEXT: ${input.next.trim() || 'none'}`,
  ].join('\n');

export async function submitWork(
  ctx: UserContext,
  actor: Actor,
  key: string,
  input: SubmitValues,
): Promise<TicketDetail> {
  const written = await inTransaction(ctx, async (trx) => {
    const scope = await requireWorkflowScope(trx, ctx.scope, key);
    assertMaySubmit(actor, scope);

    const request = { ticket: ticketAt(scope), graph: scope.graph, action: 'submit' as const };
    const target = followChoice(actor, scope, {
      choice: chooseArrow({ ...request, to: input.to }),
      to: input.to,
      personTarget: () => resolveStatus(scope.statuses, 'in_review'),
    });
    const plan = await moveToStep(trx, actor, scope, { target, verb: WORKFLOW_VERBS.submit });

    return writeTicket(trx, ctx.now, {
      ticket: scope.ticket,
      actor,
      changes: plan.changes,
      entries: [
        { type: 'report', text: submittedReport(ticketKeyOf(scope), input) },
        ...plan.entries,
      ],
    });
  });

  return finishDetail(ctx, written);
}

// Where a person's review went before workflows, from Need review only.
function personReviewTarget(scope: TicketScope, approved: boolean): StatusRow {
  if (scope.status.category !== 'in_review') {
    throw conflict(`${ticketKeyOf(scope)} is not waiting for review.`);
  }

  return resolveStatus(scope.statuses, approved ? 'reviewed' : 'todo');
}

export async function reviewTicket(
  ctx: UserContext,
  actor: Actor,
  key: string,
  input: ReviewValues,
): Promise<TicketDetail> {
  const { written, ready } = await inTransaction(ctx, async (trx) => {
    const scope = await requireWorkflowScope(trx, ctx.scope, key);
    const approved = input.verdict === 'approved';

    const action = approved ? ('approve' as const) : ('request_changes' as const);
    const request = { ticket: ticketAt(scope), graph: scope.graph, action, to: input.to };
    const target = followChoice(actor, scope, {
      choice: chooseArrow(request),
      to: input.to,
      personTarget: () => personReviewTarget(scope, approved),
    });
    const plan = await moveToStep(trx, actor, scope, {
      target,
      verb: approved ? WORKFLOW_VERBS.approve : WORKFLOW_VERBS.requestChanges,
    });

    const review = { verdict: input.verdict, rating: input.rating };
    const ticket = await writeTicket(trx, ctx.now, {
      ticket: scope.ticket,
      actor,
      changes: plan.changes,
      entries: [{ type: 'review', text: input.summary, review }, ...plan.entries],
    });

    const push = { target: target.status, rating: input.rating };

    return { written: ticket, ready: readyPush(actor, scope, push) };
  });
  if (ready) pushToUser(ctx, ctx.scope, ready);

  return finishDetail(ctx, written);
}
