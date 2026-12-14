// A workspace opened through a symlink must give the same repo identity as the real path.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { build } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'office-symlink-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const outfile = join(dir, 'repoPath.cjs');
await build({
    entryPoints: ['src/gitHistory/util/repoPath.ts'],
    bundle: true,
    platform: 'node',
    outfile,
    logLevel: 'error',
});
const { keepFolderPath, realRepoPathKey, getRelativeRepoPath } = createRequire(import.meta.url)(outfile);

const real = join(realpathSync(dir), 'real');
const link = join(dir, 'link');
mkdirSync(real);
execFileSync('git', ['init', '-q', real]);
symlinkSync(real, link, 'dir');
const gitRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: link, encoding: 'utf8' }).trim();

test('git reports the real root even from the symlinked folder', () => {
    assert.equal(realpathSync(gitRoot), realpathSync(real));
});

test('the folder path is kept when git names the same directory', async () => {
    assert.equal(await keepFolderPath(link, gitRoot), link);
    assert.equal(await keepFolderPath(real, gitRoot), real);
});

test('another directory keeps the root reported by git', async () => {
    const other = join(dir, 'other');
    mkdirSync(other);
    assert.equal(await keepFolderPath(other, gitRoot), gitRoot);
});

test('both names of a repo share one identity key', async () => {
    assert.equal(await realRepoPathKey(link), await realRepoPathKey(real));
    assert.equal(await realRepoPathKey(link + '/'), await realRepoPathKey(real));
});

test('relative paths are the same through the link as through the real path', async () => {
    const repo = await keepFolderPath(link, gitRoot);
    assert.equal(getRelativeRepoPath(repo, join(link, 'src', 'a.ts')), 'src/a.ts');
    assert.equal(getRelativeRepoPath(real, join(real, 'src', 'a.ts')), 'src/a.ts');
    assert.equal(getRelativeRepoPath(repo, join(link, '.git', 'index')), '.git/index');
});
