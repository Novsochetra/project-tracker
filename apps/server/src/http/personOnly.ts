import { createMiddleware } from 'hono/factory';
import { forbidden } from '../errors';
import type { AppEnv } from './env';

// Checked before the body, like the other refusals.
const refuseAgents = (message: string) =>
  createMiddleware<AppEnv>(async (context, next) => {
    if (context.get('actor').kind !== 'human') throw forbidden(message);
    await next();
  });

// A project's instructions go into every ticket an agent reads, so an agent could set what later
// agents are told.
export const personCreatesProjects = refuseAgents('Only a person creates a project.');

// An agent could otherwise answer its own question.
export const personAnswers = refuseAgents('Only a person answers what an agent asks.');

// Notifications are for a person's own phone; an agent's token has no device to send them to.
export const personPushes = refuseAgents('Only a person turns on notifications.');

// A project's repo and instructions go into every ticket an agent reads, so an agent could rewrite
// what later agents are told.
export const personEditsProjects = refuseAgents('Only a person changes or deletes a project.');

// A step's instructions go into every ticket an agent reads, and the arrows decide where agents may
// take a ticket, so an agent, or a prompt hidden in a ticket, could rewrite what later agents are
// told or draw itself a way around review.
export const personEditsWorkflow = refuseAgents("Only a person changes a project's workflow.");

// The order is how the person's own sidebar and Projects screen read; agents list projects as they are.
export const personOrdersProjects = refuseAgents('Only a person reorders projects.');

// A status's category decides what counts as done and its name goes into what agents read.
export const personEditsStatuses = refuseAgents("Only a person changes a project's statuses.");

// Done is the person's verdict on the work, so an agent can't finish its own (§1.2), and the undo
// belongs to the person's own move.
export const personMovesToDone = refuseAgents('Only a person can move tickets to Done.');
export const personUndoesDone = refuseAgents('Only a person undoes a move to Done.');

// A label's instructions go into the tickets agents read, so an agent could rewrite what later
// agents are told. Agents still put labels on tickets and make them by name (agentLabels.ts).
export const personEditsLabels = refuseAgents('Only a person changes labels.');

// A delete can't be undone and takes the ticket's whole history with it, so an agent, or a prompt
// hidden in a ticket, could erase the person's work.
export const personDeletesTickets = refuseAgents('Only a person deletes a ticket.');

// Comments, reports and reviews are the ticket's record: an agent could rewrite what the person
// wrote or delete the review that judged its own work. Agents still add all three.
export const personEditsActivity = refuseAgents(
  'Only a person edits or deletes comments, reports and reviews.',
);

// A delete can't be undone and removes the stored file, so an agent, or a prompt hidden in a
// ticket, could erase what the person attached. Agents still attach files.
export const personDeletesFiles = refuseAgents('Only a person deletes a file.');
