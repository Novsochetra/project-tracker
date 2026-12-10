import { replacedDescription, type Activity } from '@tracker/shared';
import { cutText, fenced, formatCount } from './text';

// Shared by every description an agent's edit kept, so a ticket edited many times stays readable
// for an agent (PT-280); 14,000 leaves the Step block its room under TICKET_TEXT_BOUND_CHARS. The
// newest goes first: it is the one a person is likeliest to ask for back, and the app keeps every
// one whole.
export const OLD_DESCRIPTIONS_BUDGET_CHARS = 14_000;

// A few lines of an old text say little and still need the cut note, so a smaller leftover only
// notes a description that doesn't fit whole.
export const OLD_DESCRIPTION_MIN_CUT_CHARS = 1_000;

export type OldDescription =
  { status: 'shown'; text: string; fullLength: number } | { status: 'noted'; fullLength: number };

const keptTexts = (activity: readonly Activity[]) =>
  activity.flatMap((item) => {
    const replaced = item.type === 'event' ? replacedDescription(item.text) : null;

    return replaced ? [{ item, oldText: replaced.oldText }] : [];
  });

// Takes the activity oldest first. Newest first, each gets what is left of the budget, cut at a
// whole line when longer (unless too little is left); from the first one not shown whole, older
// ones are only noted.
export function oldDescriptions(activity: readonly Activity[]): Map<Activity, OldDescription> {
  const views = new Map<Activity, OldDescription>();
  let room = OLD_DESCRIPTIONS_BUDGET_CHARS;
  for (const { item, oldText } of keptTexts(activity).reverse()) {
    const fullLength = oldText.length;
    const fits = fullLength <= room;
    const text = fits
      ? oldText
      : room >= OLD_DESCRIPTION_MIN_CUT_CHARS
        ? cutText(oldText, room)
        : '';
    views.set(item, text ? { status: 'shown', text, fullLength } : { status: 'noted', fullLength });
    room = fits ? room - fullLength : 0;
  }

  return views;
}

export function formatOldDescription(old: OldDescription): string {
  const length = formatCount(old.fullLength);
  if (old.status === 'noted') {
    return `The old description (${length} characters) is kept in the app, not shown here.`;
  }

  const block = `The old description:\n${fenced(old.text)}`;
  if (old.text.length === old.fullLength) return block;

  const shown = formatCount(old.text.length);
  const left = formatCount(old.fullLength - old.text.length);

  return `${block}\n(Cut after ${shown} of ${length} characters, ${left} left out. The whole old description is in the app.)`;
}
