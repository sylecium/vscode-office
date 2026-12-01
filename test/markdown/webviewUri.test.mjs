import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { build } from 'esbuild';

const vscodeStub = `
function uri(path) {
    return {
        scheme: 'file',
        path,
        fsPath: path,
        with(extra) { return { ...this, ...extra }; },
    };
}
function joinPath(base, ...parts) {
    const chunks = base.path.split('/').filter(Boolean);
    for (const part of parts) {
        if (part === '..') chunks.pop();
        else if (part !== '.') chunks.push(part);
    }
    return uri('/' + chunks.join('/'));
}
exports.Uri = { file: uri, parse: (value) => uri(value), joinPath, from: uri };
`;

async function loadParser() {
    const dir = mkdtempSync(join(tmpdir(), 'office-uri-'));
    const outfile = join(dir, 'webviewUri.cjs');
    try {
        await build({
            entryPoints: ['src/common/webviewUri.ts'],
            bundle: true,
            platform: 'node',
            format: 'cjs',
            outfile,
            logLevel: 'error',
            plugins: [{
                name: 'vscode-stub',
                setup(builder) {
                    builder.onResolve({ filter: /^vscode$/ }, () => ({ path: 'vscode', namespace: 'stub' }));
                    builder.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: vscodeStub, loader: 'js' }));
                },
            }],
        });
        return createRequire(import.meta.url)(outfile).parseWebviewResourceUri;
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

const parseWebviewResourceUri = await loadParser();
const base = {
    scheme: 'file',
    path: '/work/note.md',
    fsPath: '/work/note.md',
    with(extra) { return { ...this, ...extra }; },
};

test('relative links decode spaces and keep a literal percent', () => {
    assert.equal(parseWebviewResourceUri('dir/word1%20word2.md', base).path, '/work/dir/word1 word2.md');
    assert.equal(parseWebviewResourceUri('100%done.md', base).path, '/work/100%done.md');
});
