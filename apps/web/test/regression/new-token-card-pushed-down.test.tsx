import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ApiToken, CreatedApiToken } from '@tracker/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithApi, sheetTestSetup } from '../../src/app/test/renderWithApi';
import { TokensSection } from '../../src/features/connect/TokensSection';

// PT-293: on a phone the new token card scrolled into view once, as it showed. The list above it
// refetched after the create and brought tokens made on other computers, so the card moved down
// and most of it ended below the Connect sheet (in Chromium 30% of it showed).

const token = (id: string, name: string): ApiToken => ({
  id,
  name,
  hint: 'trk_9f8e',
  createdAt: 0,
  lastUsedAt: null,
});
const created: CreatedApiToken = {
  token: token('tok3', 'Work Mac'),
  secret: 'trk_9f8e7d6c5b4a39281706f5e4d3c2b1a0',
};
const listed = [token('tok1', 'Home Mac'), token('tok2', 'Work PC'), created.token];

const observed = new Set<() => void>();

class FakeResizeObserver {
  constructor(private readonly callback: () => void) {}

  observe() {
    observed.add(this.callback);
  }

  disconnect() {
    observed.delete(this.callback);
  }
}

const rows = () => document.querySelectorAll('[aria-label="Tokens"] li').length;

// The sheet's body shows 100–700; the card sits in it until the two other rows come in above it.
function placeBoxes(this: Element): DOMRect {
  if (!this.matches('[role="group"]')) return { top: 100, bottom: 700 } as DOMRect;

  return (rows() === 3 ? { top: 620, bottom: 810 } : { top: 500, bottom: 690 }) as DOMRect;
}

let restore: () => void;
const scrolled = vi.fn();

beforeEach(() => {
  restore = sheetTestSetup(true);
  observed.clear();
  scrolled.mockClear();
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  Element.prototype.scrollIntoView = scrolled;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(placeBoxes);
});

afterEach(() => {
  restore();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
});

describe('regression: the new token card when the list grows above it', () => {
  it('scrolls the card back into view once the list settles', async () => {
    renderWithApi(
      <div style={{ overflowY: 'auto' }}>
        <TokensSection />
      </div>,
      {
        listApiTokens: vi.fn().mockResolvedValueOnce([]).mockResolvedValue(listed),
        createApiToken: vi.fn().mockResolvedValue(created),
      },
    );
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Token name' }), 'Work Mac{Enter}');
    const card = await screen.findByRole('group', { name: 'New token Work Mac' });
    expect(scrolled).toHaveBeenCalledTimes(1);

    await waitFor(() => expect(rows()).toBe(3));
    observed.forEach((callback) => callback());
    await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(2));
    expect(scrolled.mock.contexts).toEqual([card, card]);
  });
});
