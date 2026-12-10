# Workflow canvas (proposal)

Status: **proposed, not built.** Until the tickets below land, `docs/architecture.md` §1.2 describes how the tracker works. Once they land, the parts of this file that shipped move into `architecture.md` as §1.20 and this file goes.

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

The actions keep the report and review cards, ratings, Ready for you (§1.10) and review pushes as they are: the graph decides **where** a ticket goes, the tool still decides **what is written**. Today's targets (`resolveStatus` in `services/workflow.ts`) are replaced by the arrow's target.

### What the person can't draw

- **No arrow into a step whose status is `done`**, of any action. Only a person moves a ticket to Done (§1.2); the canvas draws Done steps with a lock and "Only you move tickets here", and gives them no input handle.
- **No arrow out of a `done` step.** Leaving Done still needs the person's word (`reopen`, §1.2).
- Limits, so what an agent reads stays bounded: 40 steps and 120 arrows per project, a step name up to 60 characters (unique per project, case-insensitive), instructions up to 5,000 characters, a condition up to 200.

## 2. Data

| Table              | Columns                                                                                                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `workflow_steps`   | `id` pk, `project_id` → projects (cascade, indexed), `status_id` → statuses (cascade), `name`, `instructions` (''), `x` int, `y` int, `position` int, `created_at` bigint                                                            |
| `workflow_arrows`  | `id` pk, `project_id` → projects (cascade, indexed), `from_step_id` → workflow_steps (cascade), `to_step_id` → workflow_steps (cascade), `action`, `condition` (''), `position` int; unique (`from_step_id`, `to_step_id`, `action`) |
| `tickets` (added)  | `step_id` null → workflow_steps (set null). Null means the first step (by `position`) of the ticket's status.                                                                                                                        |
| `projects` (added) | `workflow_version` int (0), raised by every save, so two saves can't overwrite each other (409 `stale`).                                                                                                                             |

- **Migration 0041** adds the tables and columns and gives every project the default graph (below). Both dialects, SQLite and Postgres (§2.1); `dataMove/tables.ts` copies the new tables.
- **Statuses and steps stay in step:** creating a status adds a step of the same name with no arrows; deleting a status deletes its steps and their arrows (cascade), and tickets moved to the target status get `step_id` null. Renaming a status leaves its steps' names alone.
- **The default graph** (`defaultWorkflow(statuses)` in shared, also used for new projects and every template): one step per status, laid left to right in status order, and the arrows §1.2 has today: `todo` → claim → first `in_progress`; `in_progress` → submit → first `in_review`; `in_review` → approve → first `reviewed`; `in_review` → request changes → first `todo` (with `resolveStatus`'s fallbacks when a category is missing).

## 3. Enforcement (server)

Only agents are held to the graph. A person still drags a ticket anywhere on the board; the ticket then lands at the first step of the status it was dropped on (or the step they pick, §5). A person calling claim, submit or review (the API allows a session; the web never does) follows the arrow when there is one, else goes where the call went before workflows, at that status's first step (`followChoice` in `services/workflowArrows.ts`); a person's `to` that names no step answers 400 ("No step is named …"). Each call writes the target step's status and `step_id`; entering another status puts the ticket at its top, a move between steps of one status keeps its place, and the event names the step when the status has several ("submitted the work and moved it to Need review › QA"). Whatever arrows a graph holds, an agent's claim or review never takes a ticket out of Done (403, as §1.2), and `claim_next_ticket` never picks a Done ticket.

- **claim:** allowed when the ticket's step has a `claim` arrow out (the ticket moves along it), or is the target of one (a claim that resumes: the ticket stays, as claiming an In progress ticket does today). A `claim` arrow from a step to itself claims the ticket where it is. `claim_next_ticket` picks from tickets whose step has a `claim` arrow out to another step, in today's order (priority, manual order, number; `pickNextClaimable` in shared `logic/workflowClaim.ts`), and takes the first such arrow by position. `POST /tickets/:key/claim` takes an optional body `{ to }`; no body, or JSON's Content-Type with an empty body, reads as `{}`.
- **submit, approve, request changes:** the ticket's step must have an arrow out with that action. One arrow: it is taken. Several: the call names the target step with `to` (MCP and CLI; `to` in the bodies of `POST /tickets/:key/submit` and `/review`, a step name of up to 60 characters, any case), else it fails and lists them. Review no longer needs the `in_review` category, only an arrow of the verdict's action.
- **Refusals** answer 409 with what the agent can do instead: "MOB-1 is at Write tests, which no approve arrow leaves. From there an agent can: submit → Need review (when the tests pass)." (`chooseArrow`, `chooseClaim`). The move lands only while the ticket is still at the step the check read (§2's guard, now on `step_id` as well as `status_id`), so a person's move in between makes the agent's call answer 409 rather than undo it.
- **`reopen`** (the person's word, §1.2) still takes the ticket out of Done to the first step of the status named.
- **`move_ticket` is not held to the graph**, as the owner asked: an agent moves a ticket to any status that isn't Done, as today (§1.2's Done and `reopen` rules still hold). The ticket lands at the first step of that status, or at the step `to` names (`PATCH /tickets/:key { statusId }` or `{ stepId }`; `POST /tickets/:key/move` still needs `statusId`, with an optional `stepId`). A step and a status named together must agree (400); a step not of the ticket's project answers 404 "Step was not found in this project.". An agent never puts a ticket at a step of a Done status either. The cost: an agent can still take a ticket past review by moving it, as it can today, so the prompts tell agents to move tickets only when the person asks or the step's instructions say so. An agent's `create_ticket` puts the ticket at the first step of its status, as now.
- **Only a person edits the workflow** (`personEditsWorkflow` in `http/personOnly.ts`, checked before the body): its instructions go into every ticket an agent reads, so an agent, or a prompt hidden in a ticket, could otherwise rewrite what later agents are told, or draw itself a way around review.

### API

- `GET /projects/:key/workflow` → `{ version, steps, arrows }`.
- `PUT /projects/:key/workflow` with `{ version, steps, arrows }` replaces the whole graph in one transaction. The shared `validateWorkflow` checks it (limits, Done rules, unknown statuses and steps, duplicates) and the server answers 400 with the first problem, or 409 `stale` when `version` is old. Tickets at a step that the save removes get `step_id` null. The SSE stream sends `workflow` for the project.

## 4. Agents (MCP and CLI)

- `get_ticket`, `claim_ticket` and `claim_next_ticket` print a **Step** block after the project's and labels' instructions: the step's name and instructions, then the moves an agent can make from there, each with its tool, target and condition.
- `submit_for_review`, `review_ticket` and `move_ticket` take an optional `to` (a step name). `move_ticket` takes a step name or a status name (the status's first step).
- New `get_workflow { project }` prints the whole graph as text, for an agent that plans ahead. `list_tickets` takes `reviewable: true` for tickets whose step has an approve or request-changes arrow out (what the review prompt lists, instead of the `in_review` category).
- The `work` and `review` prompts stop naming statuses: "claim, follow the step's instructions, then take one of the moves the ticket lists".
- `tracker` gets the same: `--to` on `submit`, `review` and `move`, `tracker workflow PROJECT`, `tracker list --reviewable`.

## 5. Web

Entry: the project's ••• menu → **Workflow**, beside Statuses. No new package: the canvas is SVG and HTML on the gesture and motion libraries the app already ships (`@use-gesture/react`, `motion`).

- **Desktop canvas** (`wide` sheet, §4's size): steps are cards (name, status `ColorMark`, an instructions text area that grows). Drag a card by its header; it follows the pointer and settles. Drag from a card's output handle to another card to draw an arrow; on release an action sheet asks for the action and an optional "When…" condition. Arrows are curved SVG paths with an arrowhead and a chip with the action and condition; click one to edit or delete it. Drag the background to pan, pinch or Ctrl+wheel to zoom (50–150%), **Fit** to frame the graph. **Add step** asks for a status. **Cancel / Save** in the header; problems from `validateWorkflow` show on the card or arrow they concern before saving.
- **Phone editor:** dragging and wiring boxes at 375px is fiddly, so phones edit the same graph as an inset grouped list of steps in status order. A step pushes a screen with its name, status, instructions (in a white card) and a **Next** section of rows ("Submit → Need review · when the tests pass") with swipe-to-delete and **Add next step** (action sheet for the action, then the step).
- **Ticket screen:** the status row shows the step under it when the status has more than one. The status picker lists such a status's steps under it, so a person can put a ticket at a step.
- Tokens, 44px targets, springs and reduced-motion fades as `docs/ui-guidelines.md` says; sounds when an arrow is drawn or deleted and when the workflow saves.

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
