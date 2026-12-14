// The Git History watcher must ignore build output and noisy .git internals.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { build } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'office-watcher-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const outfile = join(dir, 'repoFileWatcher.cjs');
await build({
    entryPoints: ['src/gitHistory/service/repoFileWatcher.ts'],
    bundle: true,
    platform: 'node',
    outfile,
    logLevel: 'error',
    plugins: [{
        name: 'vscode-stub',
        setup(builder) {
            builder.onResolve({ filter: /^vscode$/ }, () => ({ path: 'vscode', namespace: 'stub' }));
            builder.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const workspace = {};' }));
        },
    }],
});
const { isRelevantRepoPath } = createRequire(import.meta.url)(outfile);

test('working tree files are relevant unless under a build or dependency folder', () => {
    for (const path of ['src/a.ts', '.gitignore', '.github/workflows/ci.yml', 'README.md', 'docs/build.md']) {
        assert.equal(isRelevantRepoPath(path), true, path);
    }
    for (const path of ['node_modules/x/index.js', 'packages/a/node_modules/y.js', 'out/main.js', 'dist/a.js',
        'build/a.o', 'app/.next/cache', 'target/debug/x', 'src/__pycache__/a.pyc', '.venv/bin/python', '.cache/a']) {
        assert.equal(isRelevantRepoPath(path), false, path);
    }
});

test('only the .git files that change the history are relevant', () => {
    for (const path of ['.git/HEAD', '.git/index', '.git/config', '.git/packed-refs', '.git/refs/stash',
        '.git/refs/heads/main', '.git/refs/heads/feat/x', '.git/refs/remotes/origin/main', '.git/refs/tags/v1']) {
        assert.equal(isRelevantRepoPath(path), true, path);
    }
    for (const path of ['.git/objects/ab/cdef', '.git/logs/HEAD', '.git/FETCH_HEAD', '.git/index.lock',
        '.git/refs/heads/main.lock', '.git/hooks/pre-commit', '.git/ORIG_HEAD']) {
        assert.equal(isRelevantRepoPath(path), false, path);
    }
});
