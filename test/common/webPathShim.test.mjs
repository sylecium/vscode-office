import assert from 'node:assert/strict';
import { posix } from 'node:path';
import { test } from 'node:test';
import { build } from 'esbuild';

const { outputFiles } = await build({
    entryPoints: [new URL('../../src/shims/path.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'esm',
});
const shim = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

test('join keeps the leading slash and agrees with node on dot-free paths', () => {
    const cases = [
        ['/a', 'b'], ['/', 'a'], ['a', 'b'], ['a/', '/b'], ['/a//b', 'c'], ['', '/a'], ['', 'a'], ['/a', '', 'b'], ['a\\b', 'c'],
    ];
    for (const segments of cases) {
        assert.equal(shim.join(...segments), posix.join(...segments.map((s) => s.replaceAll('\\', '/'))), JSON.stringify(segments));
    }
    assert.equal(shim.join(), '.');
    assert.equal(shim.join('/'), '/');
});

test('dirname keeps the leading slash and agrees with node', () => {
    for (const path of ['/a', '/a/b', '/a/b/c.txt', 'a', 'a/b', 'a/b/c.txt', '/', '/a/b/']) {
        assert.equal(shim.dirname(path), posix.dirname(path), path);
    }
});

test('parse reports the directory of a rooted path', () => {
    assert.equal(shim.parse('/docs/note.md').dir, '/docs');
});
