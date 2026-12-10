# Workflow canvas (proposal)

Status: **being built.** Tickets 1 and 2 (shared logic, server data) have landed; enforcement and the rest have not. Until they land, `docs/architecture.md` §1.2 describes how the tracker works. Once they land, the parts of this file that shipped move into `architecture.md` as §1.20 and this file goes.

Each project draws its own workflow on a canvas: steps with instructions, joined by arrows. Agents that connect through MCP follow it: the server refuses a claim, submit or review that is not an arrow. `move_ticket` stays as free as today (§3). The graph **replaces** the fixed flow in §1.2 (claim → submit → review); new and existing projects get a graph that does what §1.2 does today.

## 1. Model

### Steps

A **step** is a box on the canvas: a name, the status a ticket shows while it is at that step, the step's instructions and its place on the canvas. A status can hold several steps ("Write tests" and "Implement" both in In progress), so the board keeps its columns while the workflow is finer.

### Arrows

An **arrow** goes from one step to another, carries an **action** and may carry a **condition**: free text that tells the agent when to take it ("tests pass", "the design needs the person").

| Action            | Taken with                               | Writes             |
| ----------------- | ---------------------------------------- | ------------------ |
| `claim`           | `claim_ticket`, `claim_next_ticket`      | assignee, event    |
| `submit`          | `submit_for_review`                      | report card, event |
| `approve`         | `review_ticket` with `approved`          | review card, event |
| `request_changes` | `review_ticket` with `changes_requested` | review card, event |

An arrow may lead back to its own step: the action does its write (assignee, report or review card) and the ticket stays where it is. The canvas shows it as "Submit → stays at Need review".

The actions keep the report and review cards, ratings, Ready for you (§1.10) and review pushes as they are: the graph decides **where** a ticket goes, the tool still decides **what is written**. Today's targets (`resolveStatus` in `services/workflow.ts`) are replaced by the arrow's target.

### What the person can't draw

- **No arrow into a step whose status is `done`**, of any action. Only a person moves a ticket to Done (§1.2); the canvas draws Done steps with a lock and "Only you move tickets here", and gives them no input handle.
- **No arrow out of a `done` step.** Leaving Done still needs the person's word (`reopen`, §1.2).
- Limits, so what an agent reads stays bounded: 40 steps and 120 arrows per project, a step name up to 60 characters (unique per project, case-insensitive), instructions up to 5,000 characters, a condition up to 200. Since every status brings a step, a new status is refused (409, "A workflow can have up to 40 steps. Remove a step from the workflow before adding a status.") once the project has 40 steps.

## 2. Data

| Table              | Columns                                                                                                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `workflow_steps`   | `id` pk, `project_id` → projects (cascade, indexed), `status_id` → statuses (cascade), `name`, `instructions` (''), `x` int, `y` int, `position` int, `created_at` bigint                                                            |
| `workflow_arrows`  | `id` pk, `project_id` → projects (cascade, indexed), `from_step_id` → workflow_steps (cascade), `to_step_id` → workflow_steps (cascade), `action`, `condition` (''), `position` int; unique (`from_step_id`, `to_step_id`, `action`) |
| `tickets` (added)  | `step_id` null, no foreign key (below). Null means the first step (by `position`) of the ticket's status.                                                                                                                            |
| `projects` (added) | `workflow_version` int (0), raised by every save and every status change that changes the graph, so two saves can't overwrite each other (409 `stale`).                                                                              |

- **No foreign key on `tickets.step_id`.** A key would not keep it right: a save can move a step to another status, which breaks no key, so the server clears step ids that no longer fit in code after every change to the graph anyway (`clearStaleTicketSteps` in `repositories/workflowSteps.ts`: a ticket whose step is gone or belongs to another status gets null). And the data move copies tickets before `workflow_steps`, which a key from tickets to steps would refuse.
- **Migration 0041** adds the tables and columns and gives every project the default graph (below). Both dialects, SQLite and Postgres (§2.1); `dataMove/tables.ts` copies the new tables. Its backfill is a frozen copy of the default graph's rules and `resolveStatus`'s fallbacks, with its own status order (position, created_at, id), and imports nothing from shared, since a data migration must not change with later code.
- **Statuses and steps stay in step:** creating a status adds a step of the same name with no arrows, after the last step (named "QA 2" when another step already has the name); deleting a status deletes its steps and their arrows (cascade), and tickets moved to the target status get `step_id` null. A status that becomes Done loses its steps' arrows, so the saved graph stays one `validateWorkflow` accepts. Renaming a status leaves its steps' names alone. Each of these changes raises `workflow_version` first, which takes the project's row before any status, step or ticket row, in the order a save takes them, so the two never deadlock on Postgres, and a canvas opened before the change is refused as stale instead of saved over it.
- **A ticket that changes status** (a PATCH or move that names no step, a move to Done; claim, submit and review always name theirs, §3) gets `step_id` null, unless the write names a step (`writeTicket` in `services/ticketWrites.ts`).
- **The default graph** (`defaultWorkflow(statuses)` in shared, also used for new projects and every template) does exactly what claim, submit and review do today, so nothing an agent calls is refused until the person draws their own graph. One step per status, laid left to right in status order, ids `step-<statusId>` and `step-<statusId>-<action>`, and for each step, through `resolveStatus` and its fallbacks: every `todo` step: claim → the `in_progress` target; every `in_progress` step no claim leads to: a claim back to itself; every step that isn't `done`: submit → the `in_review` target; every `in_review` step: approve → the `reviewed` target and request changes → the `todo` target. A target that is the step's own status is an arrow back to the step. An arrow whose target is `done` is dropped. At most three arrows a step, so 40 steps stay within 120 arrows.
- **Where it lives:** shared `domain/workflow.ts` (types, limits, labels), `logic/workflowGraph.ts` (`defaultWorkflow`, `currentStep`, `arrowsFrom`, `findStepByName`, `nextStepPlace`, `uniqueStepName`), `logic/workflowChoice.ts` (`chooseArrow`), `logic/workflowText.ts` (`workflowStepText`, `movesSentence`), `logic/workflowValidation.ts` (`validateWorkflow`), `workflowInput` in `api/schemas.ts`; server `db/workflowTables.ts`, `repositories/workflowSteps.ts`, `services/workflowGraph.ts` (get and save), `services/workflowSave.ts` (id plan), `services/statusSteps.ts` (statuses and steps), `http/routes/workflowGraph.ts`; client `getWorkflow` and `saveWorkflow`.

## 3. Enforcement (server)

Only agents are held to the graph. A person still drags a ticket anywhere on the board; the ticket then lands at the first step of the status it was dropped on (or the step they pick, §5). A person calling claim, submit or review (the API allows a session; the web never does) follows the arrow when there is one, else goes where the call went before workflows, at that status's first step (`followChoice` in `services/workflowArrows.ts`); a person's `to` that names no step answers 400 ("No step is named …"). Each call writes the target step's status and `step_id`; entering another status puts the ticket at its top, a move between steps of one status keeps its place, and the event names the step when the status has several ("submitted the work and moved it to Need review › QA"). Whatever arrows a graph holds, an agent's claim or review never takes a ticket out of Done (403, as §1.2), and `claim_next_ticket` never picks a Done ticket.

- **claim:** allowed when the ticket's step has a `claim` arrow out (the ticket moves along it), or is the target of one (a claim that resumes: the ticket stays, as claiming an In progress ticket does today). A `claim` arrow from a step to itself claims the ticket where it is. `claim_next_ticket` picks from tickets whose step has a `claim` arrow out to another step, in today's order (priority, manual order, number; `pickNextClaimable` in shared `logic/workflowClaim.ts`), and takes the first such arrow by position. `POST /tickets/:key/claim` takes an optional body `{ to }`; no body, or JSON's Content-Type with an empty body, reads as `{}`.
- **submit, approve, request changes:** the ticket's step must have an arrow out with that action. One arrow: it is taken. Several: the call names the target step with `to` (MCP and CLI; `to` in the bodies of `POST /tickets/:key/submit` and `/review`, a step name of up to 60 characters, any case), else it fails and lists them. Review no longer needs the `in_review` category, only an arrow of the verdict's action.
- **Refusals** answer 409 with what the agent can do instead: "MOB-1 is at Write tests, which no approve arrow leaves. From there an agent can: submit → Need review (when the tests pass)." (`chooseArrow`, `chooseClaim`). The move lands only while the ticket is still at the step the check read (§2's guard, now on `step_id` as well as `status_id`), so a person's move in between makes the agent's call answer 409 rather than undo it.
- **`reopen`** (the person's word, §1.2) still takes the ticket out of Done to the first step of the status named.
- **`move_ticket` is not held to the graph**, as the owner asked: an agent moves a ticket to any status that isn't Done, as today (§1.2's Done and `reopen` rules still hold). The ticket lands at the first step of that status, or at the step `to` names (`PATCH /tickets/:key { statusId }` or `{ stepId }`; `POST /tickets/:key/move` still needs `statusId`, with an optional `stepId`). A step and a status named together must agree (400); a step not of the ticket's project answers 404 "Step was not found in this project.". An agent never puts a ticket at a step of a Done status either. The cost: an agent can still take a ticket past review by moving it, as it can today, so the prompts tell agents to move tickets only when the person asks or the step's instructions say so. An agent's `create_ticket` puts the ticket at the first step of its status, as now.
- **Only a person edits the workflow** (`personEditsWorkflow` in `http/personOnly.ts`, checked before the body): its instructions go into every ticket an agent reads, so an agent, or a prompt hidden in a ticket, could otherwise rewrite what later agents are told, or draw itself a way around review.

### API

- `GET /projects/:key/workflow` → `{ version, steps, arrows }`, read in one snapshot (a repeatable-read transaction), so the version names the steps and arrows read with it.
- `PUT /projects/:key/workflow` with `{ version, steps, arrows }` replaces the whole graph in one transaction. It raises the version first (409 `stale` when `version` is old), then the shared `validateWorkflow` checks it (limits, Done rules, unknown statuses and steps, duplicates) and the server answers 400 with the first problem. A step or arrow id that is already one of this project's is kept; any other id gets a fresh server id and arrows follow their steps. Tickets at a step that the save removes, or at a step moved to another status, get `step_id` null.
- No new SSE event: a save sends the `changed` event with the project's id, as status changes do, so the app reads that project's queries again (so the web keys its workflow query under the project).

## 4. Agents (MCP and CLI)

- `get_ticket`, `claim_ticket` and `claim_next_ticket` print a **Step** block after the project's and labels' instructions: the step's name and instructions, then the moves an agent can make from there, each with its tool, target and condition.
- `claim_ticket`, `submit_for_review` and `review_ticket` take an optional `to` (a step name). `move_ticket` takes a `step` beside its `status`: a step name, or a status name (the status's first step). (Built: `to` went on `claim_ticket` too, since several claim arrows can leave a step, and `move_ticket` names its target `step`, as it isn't an arrow; architecture §4.)
- New `get_workflow { project }` prints the whole graph as text, for an agent that plans ahead. `list_tickets` takes `reviewable: true` for tickets whose step has an approve or request-changes arrow out (what the review prompt lists, instead of the `in_review` category).
- The `work` and `review` prompts stop naming statuses: "claim, follow the step's instructions, then take one of the moves the ticket lists".
- `tracker` gets the same: `--to` on `claim`, `submit` and `review`, `--step` on `move`, `tracker workflow PROJECT`, `tracker tickets PROJECT --reviewable` (the list command is `tickets`).

## 5. Web

Entry: the project's ••• menu → **Workflow**, beside Statuses. No new package: the canvas is SVG and HTML on the gesture and motion libraries the app already ships (`@use-gesture/react`, `motion`).

- **Desktop canvas** (`wide` sheet, §4's size): steps are cards (name, status `ColorMark`, an instructions text area that grows). Drag a card by its header; it follows the pointer and settles on an 8px grid with a spring. Drag from a card's output handle to another card to draw an arrow; on release a small menu at the drop point asks for the action (the one today's flow makes between those statuses comes first) and an optional "When…" condition, and picking the action draws it. A click or Enter on the handle opens a menu of the steps it can lead to instead, for keys and for a trackpad. Arrows are curved SVG paths with an arrowhead and a chip with the action and condition; click one to edit or delete it; an arrow back to the left runs under the cards, each overlapping one a lane deeper, and an arrow back to its own step is a small loop over the card's top right with its chip (dropped on its own card, or "Stays here" in the handle's menu). Drag the background to pan, pinch or Ctrl+wheel to zoom (35–150%), the − / + buttons and the percentage (back to 100%) do the same, **Fit** frames the whole graph, loops and chips included. The canvas opens on the whole graph when that reads at 75% or more, else at 75% from the first step; the rest is a pan away. **Add step** asks for a status. Cards and chips take focus: Delete removes one with Undo in a toast and focus moves to the next card, the arrow keys nudge a card 8px (Shift: 40px), focus that lands out of sight pans it into view, and closing a menu or the arrow editor puts focus back on the handle or chip that opened it. Saving, cancelling or closing takes an Undo toast away. Done steps show a lock and "Only you move tickets here" and have no handles. **Cancel / Save** in the header; problems from `validateWorkflow` show on the card or arrow they concern before saving. The editor is its own lazy chunk, loaded when the sheet opens.
- **Phone editor:** dragging and wiring boxes at 375px is fiddly, so phones edit the same graph as an inset grouped list of steps in status order. A step pushes a screen with its name, status, instructions (in a white card) and a **Next** section of rows ("Submit → Need review", or "Submit → stays here" for an arrow back to the step, its "When…" field under it) with swipe-to-delete and **Add next step** (action sheet for the action, then the step). **Delete step** asks first.
- **Ticket screen:** the side panel's details card shows a **Step** row under the status, and the phone a line under the chips, when the status has more than one step (`currentStep`). The status picker is unchanged: putting a ticket at a step from it is left for later.
- Tokens, 44px targets, springs and reduced-motion fades as `docs/ui-guidelines.md` says; sounds when an arrow is drawn (`connect`) or deleted (`disconnect`), and the existing `sent` cue when the workflow saves.

## 6. Tests

- **Unit** (shared): `validateWorkflow`, `defaultWorkflow`, current step, arrow choice with and without `to`, the agent's Step text.
- **Integration** (server, SQLite and PGlite): the routes, migration 0041's default graph on existing data, every enforced call, status create and delete keeping steps in line, `dataMove`.
- **Regression** (kept): an agent can't submit or review along a path that has no arrow; can't reach Done through any arrow or move; can't save a workflow; a person's move between an agent's check and write makes the agent's call answer 409.
- **Component** tests for the canvas's connect and edit, and the phone editor; **Playwright** at 375×812 (list editor) and 1280×800 (canvas: add a step, connect, save, an agent call refused).

## 7. Tickets

1. **Shared:** types, zod schemas, `validateWorkflow`, `defaultWorkflow`, arrow choice, the Step text.
2. **Server data:** migration 0041 with the backfill, repositories, `GET`/`PUT` workflow, statuses and templates keeping steps in line, `dataMove`, SSE. Needs 1.
3. **Server enforcement:** claim, submit and review along arrows, `to`, moves landing on a step, `reopen`, the regression tests. Needs 2.
4. **Agent:** Step block, `to`, `get_workflow`, `reviewable`, prompts, CLI. Needs 3.
5. **Web canvas** (desktop). Needs 2.
6. **Web phone editor and ticket step.** Needs 2.

2 and 3 run in order; 4, 5 and 6 can run in parallel after them.

## 8. Version

With the default graph, claim, submit and review behave as today, and `move_ticket` stays free, so nothing an agent calls today is refused: a **minor** raise (a new feature). A refusal only comes once a person draws a graph that differs from the default.
