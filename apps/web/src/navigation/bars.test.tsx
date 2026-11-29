import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Plus } from 'lucide-react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FloatingButton } from '../components/FloatingButton';
import { NO_HOVER_QUERY, PHONE_QUERY } from '../lib/media';
import { mockPhone } from '../overlays/testing';
import { BottomBar } from './BottomBar';
import { useBottomBarVisible } from './bottomBarStore';
import { LargeTitle } from './LargeTitle';
import { NavBar } from './NavBar';
import { NavBarButton } from './NavBarButton';
import { NavigationProvider } from './NavigationProvider';

let restore: () => void = () => undefined;

afterEach(() => {
  restore();
});

function LocationProbe() {
  return <output aria-label="Location">{useLocation().pathname}</output>;
}

function BarProbe() {
  return <output aria-label="Bar">{useBottomBarVisible() ? 'raised' : 'flat'}</output>;
}

describe('NavBar', () => {
  it('shows the back button, the title and the right buttons on phones', async () => {
    restore = mockPhone(true);
    const onBack = vi.fn();
    const onAdd = vi.fn();
    const user = userEvent.setup();
    render(
      <NavBar
        title="MOB-3"
        mono
        backLabel="Mobile app"
        onBack={onBack}
        right={
          <NavBarButton aria-label="New ticket" onClick={onAdd}>
            <Plus size={20} strokeWidth={1.75} />
          </NavBarButton>
        }
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Back to Mobile app' }));
    await user.click(screen.getByRole('button', { name: 'New ticket' }));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(screen.getByText('MOB-3')).toHaveClass('mono');
  });

  it('goes back through navigation by default', async () => {
    restore = mockPhone(true);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/p/MOB']}>
        <NavigationProvider>
          <NavBar title="Mobile app" backLabel="Projects" />
          <LocationProbe />
        </NavigationProvider>
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: 'Back to Projects' }));
    expect(screen.getByRole('status', { name: 'Location' })).toHaveTextContent(/^\/$/);
  });

  it('renders nothing on desktop', () => {
    restore = mockPhone(false);
    const { container } = render(<NavBar title="Projects" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('BottomBar', () => {
  it('floats one round button over the bottom right corner instead of a bar', () => {
    restore = mockPhone(true);
    const onClick = vi.fn();
    render(
      <BottomBar floating>
        <FloatingButton icon={Plus} aria-label="New ticket" onClick={onClick} />
      </BottomBar>,
    );
    const button = screen.getByRole('button', { name: 'New ticket' });
    expect(button.closest('[data-bottom-bar]')).toHaveAttribute('data-floating');
    expect(button).toHaveTextContent('');
    button.click();
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('raises toasts while it shows on phones', () => {
    restore = mockPhone(true);
    const { unmount } = render(
      <>
        <BottomBar>
          <button type="button">New ticket</button>
        </BottomBar>
        <BarProbe />
      </>,
    );
    expect(screen.getByRole('button', { name: 'New ticket' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Bar' })).toHaveTextContent('raised');
    unmount();
    render(<BarProbe />);
    expect(screen.getByRole('status', { name: 'Bar' })).toHaveTextContent('flat');
  });

  it('is not rendered on desktop', () => {
    restore = mockPhone(false);
    render(
      <>
        <BottomBar>
          <button type="button">New ticket</button>
        </BottomBar>
        <BarProbe />
      </>,
    );
    expect(screen.queryByRole('button', { name: 'New ticket' })).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Bar' })).toHaveTextContent('flat');
  });
});

// A phone with an on-screen keyboard 300px tall, as iOS reports it: the visual viewport shrinks
// and the layout viewport stays.
function mockTouchPhoneWithKeyboard(): () => void {
  const media = Object.getOwnPropertyDescriptor(window, 'matchMedia');
  const viewport = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query === PHONE_QUERY || query === NO_HOVER_QUERY,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
  Object.defineProperty(window, 'visualViewport', {
    configurable: true,
    value: {
      height: window.innerHeight - 300,
      offsetTop: 0,
      scale: 1,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    },
  });

  return () => {
    if (media) Object.defineProperty(window, 'matchMedia', media);
    if (viewport) Object.defineProperty(window, 'visualViewport', viewport);
    else Reflect.deleteProperty(window, 'visualViewport');
  };
}

describe('BottomBar with a field of its own', () => {
  const renderBar = () =>
    render(
      <>
        <input aria-label="Title" />
        <BottomBar floating wide>
          <input type="search" aria-label="Search tickets" />
          <FloatingButton icon={Plus} aria-label="New ticket" onClick={() => undefined} />
        </BottomBar>
      </>,
    );
  const bar = () => screen.getByRole('searchbox').closest<HTMLElement>('[data-bottom-bar]')!;

  it('stays while its own field is edited, riding on the keyboard', () => {
    restore = mockTouchPhoneWithKeyboard();
    renderBar();
    expect(bar()).not.toHaveAttribute('data-lifted');
    act(() => screen.getByRole('searchbox').focus());
    expect(bar()).not.toHaveAttribute('data-hidden');
    expect(bar()).toHaveAttribute('data-lifted');
    expect(bar().style.getPropertyValue('--bar-keyboard')).toBe('300px');
  });

  it('slides away while a field outside it is edited', () => {
    restore = mockTouchPhoneWithKeyboard();
    renderBar();
    act(() => screen.getByRole('textbox', { name: 'Title' }).focus());
    expect(bar()).toHaveAttribute('data-hidden');
    expect(bar()).not.toHaveAttribute('data-lifted');
  });
});

describe('LargeTitle', () => {
  it('renders the page heading with its count', () => {
    render(<LargeTitle aside="3">Projects</LargeTitle>);
    expect(screen.getByRole('heading', { level: 1, name: 'Projects' })).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });
});
