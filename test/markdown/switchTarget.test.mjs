import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const source = readFileSync(new URL('../../src/service/markdown/switchTarget.ts', import.meta.url), 'utf8');
const { code } = transformSync(source, { loader: 'ts', format: 'esm' });
const { markdownSwitchTarget, nativeMarkdownEditor, switchFileUri } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('markdown switch target follows the editor of this file only', () => {
    const cursor = nativeMarkdownEditor('Cursor');
    const text = nativeMarkdownEditor('Visual Studio Code');
    assert.equal(markdownSwitchTarget('cweijan.markdownViewer', cursor), 'workbench.editor.markdown');
    assert.equal(markdownSwitchTarget('workbench.editor.markdown', cursor), 'cweijan.markdownViewer');
    assert.equal(markdownSwitchTarget('default', cursor), 'cweijan.markdownViewer');
    assert.equal(markdownSwitchTarget('cweijan.markdownViewer', text), 'default');
    assert.equal(switchFileUri('file:///a.md', 'file:///b.md'), undefined);
    assert.equal(switchFileUri('file:///a.md', 'file:///a.md'), 'file:///a.md');
    assert.equal(switchFileUri('file:///a.md', undefined), 'file:///a.md');
    assert.equal(switchFileUri(undefined, 'file:///a.md'), undefined);
});
