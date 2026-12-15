import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

const { outputFiles } = await build({
    entryPoints: [new URL('../../src/service/zip/zipArchive.ts', import.meta.url).pathname],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    tsconfig: new URL('../../tsconfig.json', import.meta.url).pathname,
    plugins: [{
        name: 'vscode-stub',
        setup(b) {
            b.onResolve({ filter: /^vscode$/ }, () => ({ path: 'vscode', namespace: 'stub' }));
            b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const commands = {}; export const Uri = {};' }));
        },
    }],
});
const { ZipArchive } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

const emptyZip = Buffer.concat([Buffer.from('PK\x05\x06', 'latin1'), Buffer.alloc(18)]);

test('file names are written and read back as gbk', async () => {
    const { archive } = await ZipArchive.open(emptyZip, { encoding: 'gbk' });
    await archive.addFile('中文/测试.txt', Buffer.from('hello'));
    const data = archive.toBuffer();
    assert.ok(data.includes(Buffer.from('d6d0cec4', 'hex')), 'the name is stored as gbk bytes');
    assert.ok(!data.includes(Buffer.from('中文')), 'no utf-8 copy of the name');

    const reopened = await ZipArchive.open(data);
    assert.equal(reopened.encoding, 'gbk');
    assert.deepEqual(Object.keys(reopened.fileMap), ['中文/测试.txt']);
});
