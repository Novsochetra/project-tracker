import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { DesktopHeader } from '../DesktopHeader';
import { Sidebar } from '../Sidebar';
import { projectSummary, renderWithApp } from '../test/harness';
import { SidebarLayout } from './SidebarLayout';
import { setSidebarHidden, SIDEBAR_STORAGE_KEY } from './sidebarSetting';
import { SIDEBAR_WIDTH } from './sidebarWidth';

const projects = [projectSummary()];
const stored = () => JSON.parse(localStorage.getItem(SIDEBAR_STORAGE_KEY) ?? 'null') as unknown;
const pageSays = () => document.documentElement.getAttribute('data-sidebar');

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

describe('hiding and showing the sidebar', () => {
  it('offers Hide in the sidebar, and nothing in the header while it shows', () => {
    renderShell();
    const sidebar = screen.getByRole('complementary', { name: 'Projects' });
    expect(sidebar).not.toHaveAttribute('inert');
    expect(screen.getByRole('button', { name: 'Hide sidebar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show sidebar' })).not.toBeInTheDocument();
    expect(pageSays()).toBeNull();
  });

  it('hides it, remembers that, and moves focus to Show in the header', async () => {
    const user = userEvent.setup();
    const { container } = renderShell();
    await user.click(screen.getByRole('button', { name: 'Hide sidebar' }));

    expect(pageSays()).toBe('hidden');
    expect(container.querySelector('aside')).toHaveAttribute('inert');
    expect(stored()).toEqual({ width: SIDEBAR_WIDTH.initial, hidden: true });

    const show = screen.getByRole('button', { name: 'Show sidebar' });
    expect(show.closest('header')).not.toBeNull();
    expect(show).toHaveFocus();
  });

  it('shows it again, with focus back on Hide', async () => {
    const user = userEvent.setup();
    setSidebarHidden(true);
    const { container } = renderShell();
    expect(pageSays()).toBe('hidden');

    await user.click(screen.getByRole('button', { name: 'Show sidebar' }));
    expect(pageSays()).toBeNull();
    expect(container.querySelector('aside')).not.toHaveAttribute('inert');
    expect(screen.queryByRole('button', { name: 'Show sidebar' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide sidebar' })).toHaveFocus();
    expect(stored()).toEqual({ width: SIDEBAR_WIDTH.initial, hidden: false });
  });

  it('opens hidden on a visit after it was hidden, without taking focus', () => {
    setSidebarHidden(true);
    renderShell();
    expect(pageSays()).toBe('hidden');
    expect(screen.getByRole('button', { name: 'Show sidebar' })).not.toHaveFocus();
  });

  it('takes the mark off the page when the sidebar goes, as on a phone', () => {
    setSidebarHidden(true);
    const { unmount } = renderShell();
    unmount();
    expect(pageSays()).toBeNull();
  });
});
