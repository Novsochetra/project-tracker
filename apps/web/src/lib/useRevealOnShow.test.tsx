import { render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { revealWhileSettling } from './revealWhileSettling';
import { useRevealOnShow } from './useRevealOnShow';

const reveal = { settle: vi.fn(), stop: vi.fn() };

vi.mock('./revealWhileSettling', () => ({ revealWhileSettling: vi.fn(() => reveal) }));

function Card({ settling }: { settling: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useRevealOnShow(ref, settling);

  return <div ref={ref} tabIndex={-1} role="group" aria-label="New token" />;
}

beforeEach(() => {
  vi.mocked(revealWhileSettling).mockClear();
  reveal.settle.mockClear();
  reveal.stop.mockClear();
});

describe('useRevealOnShow', () => {
  it('focuses what showed and follows it while the list beside it fetches', () => {
    const { rerender, unmount } = render(<Card settling />);
    const card = screen.getByRole('group', { name: 'New token' });
    expect(card).toHaveFocus();
    expect(revealWhileSettling).toHaveBeenCalledWith(card, true);
    expect(reveal.settle).not.toHaveBeenCalled();

    rerender(<Card settling={false} />);
    expect(reveal.settle).toHaveBeenCalledTimes(1);
    expect(revealWhileSettling).toHaveBeenCalledTimes(1);

    unmount();
    expect(reveal.stop).toHaveBeenCalledTimes(1);
  });

  it('follows only the usual second when nothing is fetching', () => {
    render(<Card settling={false} />);
    expect(revealWhileSettling).toHaveBeenCalledWith(
      screen.getByRole('group', { name: 'New token' }),
      false,
    );
  });
});
