import { currentStep, type Actor } from '@tracker/shared';
import type { Db, StatusRow } from '../db/schema';
import type { WorkflowStepRow } from '../db/workflowTables';
import { invalidInput, notFound } from '../errors';
import { listStepRows } from '../repositories/workflowSteps';
import { assertMayLeave } from './doneTickets';
import { requireStatusIn, type TicketScope } from './lookups';
import { placeName, statusChangedText, stepChangedText } from './statusEvents';
import type { PlannedChange } from './ticketChanges';
import { assertMayEnter, enterStatus, eventEntry, type ActivityEntry } from './ticketWrites';

export interface PlaceRequest {
  statusId?: string | undefined;
  stepId?: string | undefined;
  reopen?: boolean | undefined;
}

// Where a move puts a ticket. Moves are not held to the workflow's arrows, for an agent either.
export interface Place {
  status: StatusRow;
  // Null for the status's first step.
  step: WorkflowStepRow | null;
  movesWithinStatus: boolean;
  // What the move's event calls it (placeName).
  name: string;
}

// The step is looked up among the project's own, so another project's step is not found, as if it
// didn't exist, and its status is never named.
async function placeAtStep(db: Db, scope: TicketScope, request: PlaceRequest): Promise<Place> {
  const steps = await listStepRows(db, scope.project.id);
  const step = steps.find((candidate) => candidate.id === request.stepId);
  if (!step) throw notFound('Step was not found in this project.');

  const status = requireStatusIn(scope.statuses, step.statusId);
  if (request.statusId !== undefined && request.statusId !== status.id) {
    requireStatusIn(scope.statuses, request.statusId);
    throw invalidInput(`The step ${step.name} is in ${status.name}, not in the status named.`);
  }

  const stays = status.id === scope.ticket.statusId;
  const stepsInStatus = steps.filter((candidate) => candidate.statusId === status.id).length;

  return {
    status,
    step,
    movesWithinStatus: stays && currentStep(scope.ticket, steps)?.id !== step.id,
    name: placeName(status.name, step, stepsInStatus),
  };
}

function placeInStatus(scope: TicketScope, statusId: string): Place {
  const status = requireStatusIn(scope.statuses, statusId);

  return { status, step: null, movesWithinStatus: false, name: status.name };
}

// For POST /tickets/:key/move, whose body always names a status.
export async function requirePlace(
  db: Db,
  scope: TicketScope,
  request: PlaceRequest & { statusId: string },
): Promise<Place> {
  return request.stepId === undefined
    ? placeInStatus(scope, request.statusId)
    : placeAtStep(db, scope, request);
}

async function placeOfMove(
  db: Db,
  scope: TicketScope,
  request: PlaceRequest,
): Promise<Place | null> {
  if (request.stepId !== undefined) return placeAtStep(db, scope, request);

  return request.statusId === undefined ? null : placeInStatus(scope, request.statusId);
}

const entersStatus = (scope: TicketScope, place: Place): boolean =>
  place.status.id !== scope.ticket.statusId;

export const movesTicket = (scope: TicketScope, place: Place): boolean =>
  entersStatus(scope, place) || place.movesWithinStatus;

// §1.2's Done rules: an agent leaves Done only on the person's word, and never puts a ticket in
// Done, at any of its steps.
export function assertMayPlace(
  actor: Actor,
  scope: TicketScope,
  { place, reopen }: { place: Place; reopen?: boolean | undefined },
): void {
  if (entersStatus(scope, place)) assertMayLeave(actor, scope, reopen);
  if (movesTicket(scope, place)) assertMayEnter(actor, place.status);
}

export function placeEntries(scope: TicketScope, place: Place): ActivityEntry[] {
  if (entersStatus(scope, place)) return [eventEntry(statusChangedText(place.name))];

  return place.step && place.movesWithinStatus
    ? [eventEntry(stepChangedText(place.step.name))]
    : [];
}

// Without a step the write leaves stepId out, and writeTicket puts a ticket that changes status at
// its new status's first step.
export const stepOfPlace = (place: Place): { stepId?: string } =>
  place.step ? { stepId: place.step.id } : {};

export async function placeChange(
  db: Db,
  actor: Actor,
  scope: TicketScope,
  request: PlaceRequest,
): Promise<PlannedChange> {
  const place = await placeOfMove(db, scope, request);
  if (!place || !movesTicket(scope, place)) return { changes: {}, entries: [] };

  assertMayPlace(actor, scope, { place, reopen: request.reopen });
  const status = entersStatus(scope, place)
    ? await enterStatus(db, actor, place.status)
    : { statusId: place.status.id };

  return { changes: { ...status, ...stepOfPlace(place) }, entries: placeEntries(scope, place) };
}
