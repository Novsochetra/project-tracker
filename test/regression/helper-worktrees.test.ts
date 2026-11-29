import { resolve } from 'node:path';
import { ESLint } from 'eslint';
import { getFileInfo } from 'prettier';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../..');

// The files Prettier's CLI reads its ignores from when `prettier --check .` runs in the root.
const PRETTIER_IGNORE_FILES = ['.gitignore', '.prettierignore'].map((file) => resolve(ROOT, file));

const PROJECT_FILES = ['apps/web/src/main.tsx', 'eslint.config.js', 'scripts/release.ts'];

const WORKTREE_FILES = PROJECT_FILES.map((file) => `.claude/worktrees/agent-a2ce9ea1/${file}`);

async function prettierIgnores(file: string) {
  const info = await getFileInfo(resolve(ROOT, file), { ignorePath: PRETTIER_IGNORE_FILES });

  return info.ignored;
}

// A helper worktree under .claude/worktrees is a whole older copy of the repo; git leaves it out
// (.git/info/exclude), but `npm run verify` linted and format-checked it, and failed on it.
describe('npm run verify leaves helper worktrees in .claude alone', () => {
  const eslint = new ESLint({ cwd: ROOT });

  it.each(WORKTREE_FILES)('ESLint ignores %s', async (file) => {
    expect(await eslint.isPathIgnored(resolve(ROOT, file))).toBe(true);
  });

  it.each(WORKTREE_FILES)('Prettier ignores %s', async (file) => {
    expect(await prettierIgnores(file)).toBe(true);
  });

  it.each(PROJECT_FILES)('ESLint and Prettier still check %s', async (file) => {
    expect(await eslint.isPathIgnored(resolve(ROOT, file))).toBe(false);
    expect(await prettierIgnores(file)).toBe(false);
  });
});
