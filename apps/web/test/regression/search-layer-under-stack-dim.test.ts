import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '../../src');
const read = (path: string) => readFileSync(join(SRC, path), 'utf8');

const tokenValue = (css: string, name: string): number => {
  const found = new RegExp(`${name}:\\s*(\\d+);`).exec(css);
  if (!found?.[1]) throw new Error(`No ${name}`);

  return Number(found[1]);
};

// Review of PT-300: the search layer took the sheets' z-index, above the dim a pushed screen lays
// over the screen under it, so a ticket opened from the results slid over a bright layer.
describe('regression: the phone search layer stays under the stack dim', () => {
  it('sits above the screen bars and below the stack overlay', () => {
    const search = read('features/project/search/ProjectSearch.module.css');
    expect(search).toMatch(/\.presence\s*\{[^}]*z-index:\s*var\(--z-screen-layer\)/);
    const navigation = read('navigation/tokens.css');
    const design = read('design/tokens.css');
    const layer = tokenValue(navigation, '--z-screen-layer');
    expect(layer).toBeLessThan(tokenValue(navigation, '--z-stack-overlay'));
    expect(layer).toBeGreaterThan(tokenValue(design, '--z-sticky'));
    expect(layer).toBeGreaterThan(tokenValue(design, '--z-bar'));
  });
});
