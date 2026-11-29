import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SwipeActions } from '../../src/gestures/SwipeActions';

// A tap on a swiped-open row opened the ticket instead of only closing it (PT-281, PT-288,
// WebKit at 375 and 320). The row closed on any scroll in the page: the window's, which on iOS
// rests 1px down under a sticky root and moves with a finger lifting (statusBarTap), and other
// scrollers' such as the status tabs'. The tap's click then came after the close had rendered and
// went through, while the row was still sliding shut. It also asked the last render whether the
// row was open, so a click before the open state rendered went through too.

const base = { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientY: 20 };

function startDrag(target: Element, dx: number) {
  fireEvent.pointerDown(target, { ...base, clientX: 300 });
  fireEvent.pointerMove(target, { ...base, clientX: 300 + dx / 2 });
  fireEvent.pointerMove(target, { ...base, clientX: 300 + dx });
}

// A touch drag makes no click; the one a mouse drag would make in the same task is swallowed.
const nextTask = () => act(() => new Promise((resolve) => setTimeout(resolve, 5)));

async function swipeOpen(target: Element) {
  startDrag(target, -250);
  fireEvent.pointerUp(target, { ...base, clientX: 50 });
  await nextTask();
}

function renderList() {
  const onOpen = vi.fn();
  render(
    <div>
      <div data-testid="tabs" />
      <div data-testid="list">
        <SwipeActions
          trailing={[
            { label: 'Status', tone: 'neutral', onTrigger: vi.fn() },
            { label: 'Labels', tone: 'dark', onTrigger: vi.fn() },
            { label: 'Delete', tone: 'danger', onTrigger: vi.fn() },
          ]}
        >
          <button type="button" onClick={onOpen}>
            MOB-1
          </button>
        </SwipeActions>
      </div>
    </div>,
  );
  const button = screen.getByRole('button', { name: 'MOB-1' });

  return { onOpen, button, root: button.closest('[data-swipe-row]')! };
}

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 320,
    bottom: 52,
    width: 320,
    height: 52,
    toJSON: () => ({}),
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a tap on a swiped-open row', () => {
  it('only closes it after the window scrolled', async () => {
    const { onOpen, button, root } = renderList();
    await swipeOpen(button);
    fireEvent.scroll(document);
    expect(root).toHaveAttribute('data-swipe-open', 'trailing');
    fireEvent.click(button);
    expect(onOpen).not.toHaveBeenCalled();
    expect(root).not.toHaveAttribute('data-swipe-open');
  });

  it('only closes it after another scroller scrolled', async () => {
    const { onOpen, button, root } = renderList();
    await swipeOpen(button);
    fireEvent.scroll(screen.getByTestId('tabs'));
    expect(root).toHaveAttribute('data-swipe-open', 'trailing');
    fireEvent.click(button);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('is swallowed while the row slides shut after its list scrolled', async () => {
    const { onOpen, button, root } = renderList();
    await swipeOpen(button);
    fireEvent.scroll(screen.getByTestId('list'));
    expect(root).not.toHaveAttribute('data-swipe-open');
    fireEvent.click(button);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('is swallowed while the row is still being dragged open', () => {
    const { onOpen, button } = renderList();
    startDrag(button, -120);
    fireEvent.click(button);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('opens the ticket once the row is back in place', async () => {
    const { onOpen, button } = renderList();
    await swipeOpen(button);
    fireEvent.click(button);
    await act(() => new Promise((resolve) => setTimeout(resolve, 1_000)));
    fireEvent.click(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
