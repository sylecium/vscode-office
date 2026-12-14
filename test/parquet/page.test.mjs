import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, test } from 'node:test';
import { build } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'office-parquet-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const outfile = join(dir, 'parquetParser.mjs');
await build({
    entryPoints: ['src/react/view/parquet/parquetParser.ts'],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile,
    logLevel: 'error',
});
const { openParquetFile, readParquetPage, writeParquetBuffer } = await import(pathToFileURL(outfile).href);

const columns = [{ name: 'n', type: 'INT32' }];
const rows = Array.from({ length: 60 }, (_, index) => ({ n: index }));
const info = await openParquetFile(writeParquetBuffer(columns, rows));

test('a parquet page reads only its row range', async () => {
    const first = await readParquetPage(info.file, info.metadata, 0, 50);
    const second = await readParquetPage(info.file, info.metadata, 1, 50);
    assert.equal(first.length, 50);
    assert.equal(first[0].n, 0);
    assert.equal(first[49].n, 49);
    assert.equal(second.length, 10);
    assert.equal(second[0].n, 50);
    assert.equal(second[9].n, 59);
    assert.deepEqual(await readParquetPage(info.file, info.metadata, 2, 50), []);
});
