import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const source = readFileSync(new URL('../../src/service/markdown/chromiumPaths.ts', import.meta.url), 'utf8');
const { code } = transformSync(source, { loader: 'ts', format: 'esm' });
const { wslChromiumCandidates, isWslEnvironment } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('WSL candidates include Windows browsers and skip profile folders', () => {
    const paths = wslChromiumCandidates(['Ada', 'Public', 'Default', 'desktop.ini']);
    assert.ok(paths.includes('/mnt/c/Program Files/Microsoft/Edge/Application/msedge.exe'));
    assert.ok(paths.includes('/mnt/c/Users/Ada/AppData/Local/Google/Chrome/Application/chrome.exe'));
    assert.equal(paths.some((path) => path.includes('/Users/Public/')), false);
    assert.equal(paths.some((path) => path.includes('desktop.ini')), false);
});

test('WSL is Linux with a distro name or the interop binfmt', () => {
    assert.equal(isWslEnvironment('linux', { WSL_DISTRO_NAME: 'Ubuntu' }, false), true);
    assert.equal(isWslEnvironment('linux', {}, true), true);
    assert.equal(isWslEnvironment('linux', {}, false), false);
    assert.equal(isWslEnvironment('win32', { WSL_DISTRO_NAME: 'Ubuntu' }, true), false);
});
