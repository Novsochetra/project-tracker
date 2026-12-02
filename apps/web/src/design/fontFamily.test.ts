import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SOURCE = join(import.meta.dirname, '..');
const TOKENS = readFileSync(join(SOURCE, 'design/tokens.css'), 'utf8');
const ENTRY = readFileSync(join(SOURCE, 'main.tsx'), 'utf8');

const families = (token: string): string[] =>
  (new RegExp(`${token}:\\s*([^;]+);`).exec(TOKENS)?.[1] ?? '')
    .split(',')
    .map((family) => family.trim().replace(/^'|'$/g, ''));

const shippedFamily = (fontPackage: string): string | undefined =>
  /font-family:\s*'([^']+)'/.exec(
    readFileSync(createRequire(import.meta.url).resolve(`${fontPackage}/index.css`), 'utf8'),
  )?.[1];

describe('the app’s typeface', () => {
  it('is Figtree first, with the system’s fonts behind it while it loads', () => {
    const [first, ...fallbacks] = families('--font-sans');

    expect(first).toBe('Figtree Variable');
    expect(fallbacks).toContain('-apple-system');
    expect(fallbacks.at(-1)).toBe('sans-serif');
  });

  it('ships the fonts its tokens name, so they never depend on what a device has', () => {
    for (const fontPackage of ['@fontsource-variable/figtree', '@fontsource-variable/geist-mono']) {
      expect(ENTRY).toContain(`import '${fontPackage}';`);
    }

    expect(shippedFamily('@fontsource-variable/figtree')).toBe(families('--font-sans')[0]);
    expect(families('--font-mono')).toContain(shippedFamily('@fontsource-variable/geist-mono'));
  });
});
