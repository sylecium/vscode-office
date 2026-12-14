import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';
import { Pack, WriteEntry } from 'tar';

const dir = mkdtempSync(join(tmpdir(), 'office-tar-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const outfile = join(dir, 'tarUtils.cjs');
await build({
    entryPoints: ['src/service/compress/tarUtils.ts'],
    bundle: true,
    platform: 'node',
    outfile,
    logLevel: 'error',
    alias: { '@': join(process.cwd(), 'src') },
    plugins: [{
        name: 'vscode-stub',
        setup(builder) {
            builder.onResolve({ filter: /^vscode$/ }, () => ({ path: 'vscode', namespace: 'stub' }));
            builder.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: 'export const commands = {}, Uri = {};' }));
        },
    }],
});
const { extractTarEntries, listTarEntries } = createRequire(import.meta.url)(outfile);

async function archive(files) {
    let pack = new Pack();
    for (const file of files) {
        pack = pack.add(new WriteEntry(file.header, file.body));
    }
    pack.end();
    const chunks = [];
    for await (const chunk of pack) chunks.push(Buffer.from(chunk));
    return Buffer.concat(chunks);
}

const raw = await archive([
    { header: { path: 'notes/a.txt' }, body: 'hello' },
    { header: { path: 'notes/b.txt' }, body: 'skip' },
    { header: { path: 'notes', type: 'Directory' } },
]);

test('listing reads a tar and a gzip tar', async () => {
    for (const data of [raw, gzipSync(raw)]) {
        const entries = await listTarEntries(data);
        assert.deepEqual(entries.map((entry) => [entry.path, entry.isDirectory, entry.size]), [
            ['notes/a.txt', false, 5],
            ['notes/b.txt', false, 4],
            ['notes', true, 0],
        ]);
    }
});

test('extraction writes the requested file only', async () => {
    const dest = join(dir, 'out');
    await extractTarEntries(raw, dest, ['notes/a.txt']);
    assert.equal(readFileSync(join(dest, 'notes/a.txt'), 'utf8'), 'hello');
    assert.equal(existsSync(join(dest, 'notes/b.txt')), false);
});

test('an entry path cannot leave the destination', async () => {
    const escaped = await archive([{ header: { path: '../x.txt' }, body: 'nope' }]);
    const dest = join(dir, 'safe');
    await assert.rejects(() => extractTarEntries(escaped, dest), /Unsafe archive entry path/);
    assert.equal(existsSync(join(dir, 'x.txt')), false);
    assert.equal(existsSync(join(dest, 'x.txt')), false);
});
