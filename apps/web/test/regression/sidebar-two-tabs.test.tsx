import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { DesktopHeader } from '../../src/app/DesktopHeader';
import { HeaderError, SidebarError } from '../../src/app/ShellError';
import { Sidebar } from '../../src/app/Sidebar';
import { SidebarLayout } from '../../src/app/sidebar';
import { setSidebarHidden, SIDEBAR_STORAGE_KEY } from '../../src/app/sidebar/sidebarSetting';
import { projectSummary, renderWithApp } from '../../src/app/test/harness';

// PT-304's review. The sidebar's parts each read its setting from storage as they rendered, and
// only this tab's own writes told them to: after another tab showed or hid the sidebar, the
// header and the sidebar picked that up on their next render (a navigation) and the page's mark
// did not. With both hidden and the other tab showing it, this tab lost its Show button while its
// sidebar stayed hidden; the other way round, a sidebar still in sight went inert.

const projects = [projectSummary()];
const pageSays = () => document.documentElement.getAttribute('data-sidebar');
const sidebar = () => document.querySelector('aside')!;

function otherTabSaves(hidden: boolean): void {
  localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify({ width: 240, hidden }));
  window.dispatchEvent(new StorageEvent('storage', { key: SIDEBAR_STORAGE_KEY }));
}

const renderShell = () =>
  renderWithApp(
    <>
      <SidebarLayout />
      <Sidebar />
      <DesktopHeader />
    </>,
    { projects },
  );

afterEach(() => {
  setSidebarHidden(false);
  localStorage.clear();
});

describe('regression: the sidebar’s parts agree after another tab hides or shows it', () => {
  it('shows it here too, button and page together, once the other tab shows it', async () => {
    const user = userEvent.setup();
    setSidebarHidden(true);
    renderShell();

    act(() => otherTabSaves(false));
    await user.click(screen.getByRole('button', { name: 'All projects' }));

    expect(pageSays()).toBeNull();
    expect(sidebar()).not.toHaveAttribute('inert');
    expect(screen.queryByRole('button', { name: 'Show sidebar' })).not.toBeInTheDocument();
  });

  it('hides it here too, leaving its Show button, once the other tab hides it', () => {
    renderShell();

    act(() => otherTabSaves(true));

    expect(pageSays()).toBe('hidden');
    expect(sidebar()).toHaveAttribute('inert');
    expect(screen.getByRole('button', { name: 'Show sidebar' })).toBeInTheDocument();
  });

  it('never trusts a write it wasn’t told about over what it shows', async () => {
    const user = userEvent.setup();
    setSidebarHidden(true);
    renderShell();

    localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify({ width: 240, hidden: false }));
    await user.click(screen.getByRole('button', { name: 'Show sidebar' }));

    expect(pageSays()).toBeNull();
    expect(screen.getByRole('button', { name: 'Hide sidebar' })).toHaveFocus();
  });
});

// The header and the sidebar each have a fallback for when they fail, which showed neither button.
describe('regression: a hidden sidebar keeps its way back when the header or sidebar fails', () => {
  it('offers Show in the header’s fallback while the sidebar is hidden, and only then', async () => {
    const user = userEvent.setup();
    setSidebarHidden(true);
    renderWithApp(
      <>
        <SidebarLayout />
        <SidebarError />
        <HeaderError />
      </>,
      { projects },
    );
    expect(sidebar()).toHaveAttribute('inert');

    await user.click(screen.getByRole('button', { name: 'Show sidebar' }));
    expect(pageSays()).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show sidebar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide sidebar' })).toHaveFocus();
  });

  it('offers Hide in the sidebar’s fallback', async () => {
    const user = userEvent.setup();
    renderWithApp(
      <>
        <SidebarLayout />
        <SidebarError />
        <DesktopHeader />
      </>,
      { projects },
    );

    await user.click(screen.getByRole('button', { name: 'Hide sidebar' }));
    expect(pageSays()).toBe('hidden');
    expect(screen.getByRole('button', { name: 'Show sidebar' })).toHaveFocus();
  });
});
