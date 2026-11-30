import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetListView } from '../../src/features/project/listViewStore';
import { renderProject } from '../../src/features/project/test/renderProject';
import { mockPhone, skipAnimations } from '../../src/overlays/testing';

vi.mock('../../src/features/projects/ProjectOptionsButton', () => ({
  ProjectOptionsButton: () => null,
}));

const KEYBOARD = 336;

// A visual viewport the keyboard has shortened, as iOS reports it.
function keyboardUp(): () => void {
  const saved = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  const viewport = Object.assign(new EventTarget(), {
    height: window.innerHeight - KEYBOARD,
    offsetTop: 0,
    scale: 1,
  });
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });

  return () => {
    if (saved) Object.defineProperty(window, 'visualViewport', saved);
    else Reflect.deleteProperty(window, 'visualViewport');
  };
}

let restore: Array<() => void> = [];

beforeEach(() => {
  restore = [skipAnimations(), mockPhone(true), keyboardUp()];
});

afterEach(() => {
  restore.forEach((undo) => undo());
  resetListView('MOB');
});

// PT-300: the phone's search field sat in the bottom bar and rode up on the keyboard by the
// visual viewport's events, which come late, so it jumped after the keyboard and left a gap;
// the list under it could not be scrolled while the field had focus. Now the field is at the
// top of a layer of its own, and the results end where the keyboard starts.
describe('regression: phone search is a layer, not a field on the keyboard', () => {
  it('opens the field at the top with the results ending at the keyboard', async () => {
    const user = userEvent.setup();
    renderProject();
    await screen.findByRole('region', { name: 'To do' });
    await user.click(screen.getByRole('button', { name: 'Search' }));
    const layer = screen.getByRole('dialog', { name: 'Search tickets' });
    const field = within(layer).getByRole('searchbox', { name: 'Search tickets' });
    expect(field).toHaveFocus();
    expect(field.closest('[data-bottom-bar]')).toBeNull();
    expect(layer.style.getPropertyValue('--search-keyboard')).toBe(`${KEYBOARD}px`);
    expect(within(layer).getByRole('list', { name: 'Recent' })).toBeInTheDocument();
  });

  it('cancels with the search cleared', async () => {
    const user = userEvent.setup();
    renderProject();
    await screen.findByRole('region', { name: 'To do' });
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await user.type(screen.getByRole('searchbox', { name: 'Search tickets' }), 'nothing');
    expect(screen.getByText('No matches for “nothing”')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(screen.getByRole('searchbox', { name: 'Search tickets' })).toHaveValue('');
  });
});
