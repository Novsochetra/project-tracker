import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetListView } from '../../src/features/project/listViewStore';
import { renderProject } from '../../src/features/project/test/renderProject';
import { isBodyScrollLocked } from '../../src/overlays/scrollLock';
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

  it('cancels with Cancel or Escape, gives focus back to the capsule and starts empty', async () => {
    const user = userEvent.setup();
    renderProject();
    await screen.findByRole('region', { name: 'To do' });
    const capsule = screen.getByRole('button', { name: 'Search' });
    await user.click(capsule);
    const field = screen.getByRole('searchbox', { name: 'Search tickets' });
    await user.type(field, 'nothing');
    const layer = screen.getByRole('dialog', { name: 'Search tickets' });
    expect(within(layer).getByRole('status')).toHaveTextContent('No matches for “nothing”');
    await user.click(screen.getByRole('button', { name: 'Clear' }));
    expect(field).toHaveValue('');
    expect(field).toHaveFocus();
    await user.type(field, 'mob{Enter}');
    expect(field).not.toHaveFocus();
    // The Search key put the keyboard away; Escape still closes the layer.
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(capsule).toHaveFocus());
    expect(isBodyScrollLocked()).toBe(false);
    await user.click(capsule);
    expect(screen.getByRole('searchbox', { name: 'Search tickets' })).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  // Second review of PT-300: the Search key's blur left focus on the page, and Tab then reached
  // New ticket and the capsule behind the layer.
  it('keeps Tab inside the layer after the Search key', async () => {
    const user = userEvent.setup();
    renderProject();
    await screen.findByRole('region', { name: 'To do' });
    await user.click(screen.getByRole('button', { name: 'Search' }));
    const layer = screen.getByRole('dialog', { name: 'Search tickets' });
    await user.type(within(layer).getByRole('searchbox'), 'mob{Enter}');
    expect(layer).toHaveFocus();
    await user.tab();
    expect(layer).toContainElement(document.activeElement as HTMLElement);
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(layer).toContainElement(document.activeElement as HTMLElement);
  });

  // Review of PT-300: the layer stays under a ticket opened from it, and its scroll lock kept the
  // ticket's status bar tap from scrolling to the top.
  it('releases the page while a ticket opened from it is on top, and keeps the search', async () => {
    const user = userEvent.setup();
    renderProject();
    await screen.findByRole('region', { name: 'To do' });
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(isBodyScrollLocked()).toBe(true);
    await user.type(screen.getByRole('searchbox', { name: 'Search tickets' }), 'mob-3');
    const layer = screen.getByRole('dialog', { name: 'Search tickets' });
    await user.click(within(layer).getByRole('button', { name: /^MOB-3\b/ }));
    await waitFor(() =>
      expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent('/p/MOB/3'),
    );
    await waitFor(() => expect(isBodyScrollLocked()).toBe(false));
    expect(screen.getByDisplayValue('mob-3')).toBeInTheDocument();
  });
});
