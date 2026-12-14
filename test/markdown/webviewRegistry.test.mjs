import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

const bundle = async entry => {
    const { outputFiles } = await build({
        entryPoints: [new URL(`../../src/service/markdown/${entry}`, import.meta.url).pathname],
        bundle: true,
        write: false,
        format: 'esm',
        platform: 'neutral',
        plugins: [{
            name: 'vscode-stub',
            setup(build) {
                build.onResolve({ filter: /^vscode$/ }, () => ({ path: 'vscode', namespace: 'stub' }));
                build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const Uri = class {};' }));
            },
        }],
    });
    return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
};

const fileUri = path => ({ with: () => ({ toString: () => `file://${path}` }) });

test('closing one webview keeps the registration of another one on the same file', async () => {
    const { registerMarkdownWebview, unregisterMarkdownWebview, getMarkdownWebviewHandler } = await bundle('blockScroll.ts');
    const uri = fileUri('/a.md');
    const first = { name: 'first' };
    const second = { name: 'second' };
    registerMarkdownWebview(uri, first);
    registerMarkdownWebview(uri, second);
    unregisterMarkdownWebview(uri, first);
    assert.equal(getMarkdownWebviewHandler(uri), second);
    unregisterMarkdownWebview(uri, second);
    assert.equal(getMarkdownWebviewHandler(uri), undefined);
});
