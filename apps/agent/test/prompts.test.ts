import { describe, expect, it } from 'vitest';
import { reviewPrompt } from '../src/prompts/review';
import { workPrompt } from '../src/prompts/work';

describe('work prompt', () => {
  const text = workPrompt.text(' mob ');

  it('runs the worker loop for the project', () => {
    expect(text).toContain('The project key is "MOB".');
    expect(text).toContain('1. Call claim_next_ticket with project "MOB".');
    expect(text).toContain('every comment and the last review');
    expect(text).toContain('Use add_comment to record important decisions');
    expect(text).toContain('Verify before you move on.');
    expect(text).toContain('call submit_for_review with a clear summary');
  });

  it('sets the rules for Done, blockers and how many tickets to take', () => {
    expect(text).toContain('Never move a ticket to Done.');
    expect(text).toContain('leave the ticket at its step');
    expect(text).toContain('only if I asked for more than one');
  });

  it('attaches results that are not code and lists them as output', () => {
    expect(text).toContain(
      "- Attach results that aren't code (a draft, a CSV, a PDF, an image) with attach_file, and list them under output when you call submit_for_review.",
    );
  });

  it('verifies code with tests and build, and other work against the instructions', () => {
    expect(text).toContain('When the work is code, run the relevant tests, type checks and build');
    expect(text).toContain(
      "Otherwise check the result against the ticket and the project's instructions.",
    );
  });

  it("follows the ticket's workflow step and takes a move it lists, naming no status", () => {
    expect(text).toContain('Read the Step block after the instructions');
    expect(text).toContain("Follow the step's instructions");
    expect(text).toContain('7. Take one of the moves the Step block lists, with the tool it names');
    expect(text).toContain("pass to with the step's name when it lists several moves of that kind");
    expect(text).toContain(
      "- Use move_ticket only when I ask you to or the step's instructions say so.",
    );
    expect(text).not.toMatch(/To do|In progress|Need review|Reviewed/);
  });

  it('finds the project first when none is given', () => {
    const withoutProject = workPrompt.text(undefined);
    expect(withoutProject).toContain('First call list_projects to find the project key.');
    expect(workPrompt.text('  ')).toBe(withoutProject);
  });
});

describe('review prompt', () => {
  const text = reviewPrompt.text('MOB');

  it('runs the reviewer loop for the project', () => {
    expect(text).toContain('Call list_tickets with project "MOB" and reviewable true');
    expect(text).toContain('Call get_ticket');
    expect(text).toContain('not just against the report');
  });

  it('verifies code with the diff, tests and build, and other work against the instructions', () => {
    expect(text).toContain(
      'When the work is code, read the diff and the changed files, run the tests',
    );
    expect(text).toContain(
      "Otherwise check the result against the ticket and the project's instructions.",
    );
  });

  it('includes the rating rubric and the approval rule', () => {
    expect(text).toContain('5: fully meets the requirement, with good quality and tests');
    expect(text).toContain('4: meets the requirement, with minor nits');
    expect(text).toContain('3: works, but has notable issues');
    expect(text).toContain('2: partially meets the requirement');
    expect(text).toContain('1: does not meet the requirement');
    expect(text).toContain(
      '"approved" only when the requirement is fully met and your verification passed',
    );
    expect(text).toContain('"changes_requested", with specific, actionable feedback');
    expect(text).toContain('Never move a ticket to Done.');
  });

  it("reviews along the step's moves, naming no status", () => {
    expect(text).toContain("follow the step's instructions for the review");
    expect(text).toContain(
      "pass to with the step's name when the Step block lists several moves for that verdict",
    );
    expect(text).toContain(
      "- Use move_ticket only when I ask you to or the step's instructions say so.",
    );
    expect(text).not.toMatch(/To do|In progress|Need review|Reviewed|in_review/);
  });

  it('finds the project first when none is given', () => {
    const withoutProject = reviewPrompt.text(undefined);
    expect(withoutProject).toContain('First call list_projects to find the project key.');
  });
});
