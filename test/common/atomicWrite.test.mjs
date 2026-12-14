import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
import { chmodSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const stub = `
export const FileType = { File: 1, Directory: 2, SymbolicLink: 64 };
export const Uri = {
    joinPath: (uri, ...parts) => {
        const segments = uri.path.split('/');
        for (const part of parts) {
            if (part === '..') segments.pop(); else segments.push(part);
        }
        return { path: segments.join('/') };
    },
};
export const workspace = { fs: globalThis.fakeFs };
`;

const { outputFiles } = await build({
    entryPoints: [new URL('../../src/common/workspaceFs.ts', import.meta.url).pathname],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    plugins: [{
        name: 'vscode-stub',
        setup(b) {
            b.onResolve({ filter: /^vscode$/ }, () => ({ path: 'vscode', namespace: 'stub' }));
            b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: stub }));
        },
    }],
});

const createFs = (options = {}) => {
    const files = new Map();
    return {
        files,
        stat: async uri => {
            if (!files.has(uri.path)) throw new Error('missing');
            return { type: options.symlink ? 65 : 1 };
        },
        writeFile: async (uri, bytes) => {
            if (options.failOnTemp && uri.path.endsWith('.tmp')) {
                files.set(uri.path, new Uint8Array(0));
                throw new Error('disk full');
            }
            files.set(uri.path, bytes);
        },
        rename: async (from, to) => {
            if (options.failRename) throw new Error('rename failed');
            files.set(to.path, files.get(from.path));
            files.delete(from.path);
        },
        delete: async uri => { files.delete(uri.path); },
    };
};

const load = async fs => {
    globalThis.fakeFs = fs;
    return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}#${Math.random()}`);
};

test('the target is replaced through a temporary file that is gone afterwards', async () => {
    const fs = createFs();
    fs.files.set('/d/a.zip', new Uint8Array([1]));
    const { writeFileAtomic } = await load(fs);
    await writeFileAtomic({ path: '/d/a.zip' }, new Uint8Array([2, 3]));
    assert.deepEqual([...fs.files.keys()], ['/d/a.zip']);
    assert.deepEqual([...fs.files.get('/d/a.zip')], [2, 3]);
});

test('a failed write keeps the original and removes the temporary file', async () => {
    for (const options of [{ failOnTemp: true }, { failRename: true }]) {
        const fs = createFs(options);
        fs.files.set('/d/a.zip', new Uint8Array([1]));
        const { writeFileAtomic } = await load(fs);
        await assert.rejects(writeFileAtomic({ path: '/d/a.zip' }, new Uint8Array([2])));
        assert.deepEqual([...fs.files.keys()], ['/d/a.zip']);
        assert.deepEqual([...fs.files.get('/d/a.zip')], [1]);
    }
});

test('an empty buffer is refused unless the format allows it', async () => {
    const fs = createFs();
    fs.files.set('/d/a.zip', new Uint8Array([1]));
    const { writeFileAtomic } = await load(fs);
    await assert.rejects(writeFileAtomic({ path: '/d/a.zip' }, new Uint8Array(0)), /empty/);
    assert.deepEqual([...fs.files.get('/d/a.zip')], [1]);
    await writeFileAtomic({ path: '/d/a.zip' }, new Uint8Array(0), { allowEmpty: true });
    assert.equal(fs.files.get('/d/a.zip').length, 0);
});

test('a symbolic link is written in place', async () => {
    const fs = createFs({ symlink: true });
    fs.files.set('/d/link.zip', new Uint8Array([1]));
    const { writeFileAtomic } = await load(fs);
    await writeFileAtomic({ path: '/d/link.zip' }, new Uint8Array([9]));
    assert.deepEqual([...fs.files.keys()], ['/d/link.zip']);
    assert.deepEqual([...fs.files.get('/d/link.zip')], [9]);
});

test('a local file is replaced through the OS, keeps its permissions and leaves no temporary file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'atomic-'));
    const target = join(dir, 'a.xlsx');
    writeFileSync(target, 'old');
    chmodSync(target, 0o640);
    const { writeFileAtomic } = await load(createFs());
    await writeFileAtomic({ scheme: 'file', fsPath: target, path: target }, new Uint8Array([65, 66]));
    assert.equal(readFileSync(target, 'utf8'), 'AB');
    assert.equal(statSync(target).mode & 0o777, 0o640);
    assert.deepEqual(readdirSync(dir), ['a.xlsx']);
});
