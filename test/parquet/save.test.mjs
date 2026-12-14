import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, test } from 'node:test';
import { build } from 'esbuild';
import { parquetWriteBuffer } from 'hyparquet-writer';

const dir = mkdtempSync(join(tmpdir(), 'office-parquet-save-'));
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
const { openParquetFile, readAllParquetRows, writeParquetBuffer } = await import(pathToFileURL(outfile).href);

const reopen = async buffer => {
    const info = await openParquetFile(buffer);
    return { info, rows: await readAllParquetRows(info.file, info.metadata) };
};
const saveEdited = async (buffer, edit) => {
    const { info, rows } = await reopen(buffer);
    edit(rows);
    return reopen(writeParquetBuffer(info.columns, rows, info.metadata.schema));
};

test('a DOUBLE column of whole numbers stays DOUBLE and keeps values above 2^31', async () => {
    const original = parquetWriteBuffer({ columnData: [{ name: 'd', type: 'DOUBLE', data: [1, 3000000000, 2] }] });
    const saved = await saveEdited(original, rows => { rows[0].d = 5000000000; });
    assert.equal(saved.info.columns[0].type, 'DOUBLE');
    assert.deepEqual(saved.rows.map(row => row.d), [5000000000, 3000000000, 2]);
});

test('an INT64 column keeps values above 2^31 and its nulls', async () => {
    const original = parquetWriteBuffer({ columnData: [{ name: 'n', type: 'INT64', data: [5000000000n, null, 7n] }] });
    const saved = await saveEdited(original, rows => { rows[2].n = 8; });
    assert.equal(saved.info.columns[0].type, 'INT64');
    assert.deepEqual(saved.rows.map(row => row.n), [5000000000n, null, 8n]);
});

test('strings, booleans and timestamps are rewritten with their type', async () => {
    const original = parquetWriteBuffer({
        columnData: [
            { name: 's', type: 'STRING', data: ['a', null] },
            { name: 'b', type: 'BOOLEAN', data: [true, false] },
            { name: 't', type: 'TIMESTAMP', data: [new Date(1e12), null] },
        ],
    });
    const saved = await saveEdited(original, rows => { rows[1].s = 'z'; });
    assert.deepEqual(saved.info.columns.map(column => column.type), ['UTF8', 'BOOLEAN', 'TIMESTAMP_MILLIS']);
    assert.deepEqual(saved.rows.map(row => row.s), ['a', 'z']);
    assert.deepEqual(saved.rows.map(row => row.t), [new Date(1e12), null]);
});

test('a value that does not fit the column type is rejected instead of erased', async () => {
    const original = parquetWriteBuffer({ columnData: [{ name: 'n', type: 'INT32', data: [1, 2] }] });
    await assert.rejects(saveEdited(original, rows => { rows[0].n = 'abc'; }), /Invalid number/);
});

test('a file with a nested column cannot be saved', async () => {
    const original = parquetWriteBuffer({
        columnData: [
            { name: 'id', data: [1, 2] },
            { name: 'tags', data: [['a', 'b'], ['c']] },
        ],
        schema: [
            { name: 'root', num_children: 2 },
            { name: 'id', type: 'INT32', repetition_type: 'REQUIRED' },
            { name: 'tags', repetition_type: 'OPTIONAL', num_children: 1, converted_type: 'LIST' },
            { name: 'list', repetition_type: 'REPEATED', num_children: 1 },
            { name: 'element', type: 'BYTE_ARRAY', repetition_type: 'OPTIONAL', converted_type: 'UTF8' },
        ],
    });
    const { info, rows } = await reopen(original);
    assert.throws(() => writeParquetBuffer(info.columns, rows, info.metadata.schema), /nested columns/);
});

test('a column type that cannot be reproduced cannot be saved', async () => {
    const original = parquetWriteBuffer({ columnData: [{ name: 'u', type: 'UUID', data: ['123e4567-e89b-12d3-a456-426614174000'] }] });
    const { info, rows } = await reopen(original);
    assert.throws(() => writeParquetBuffer(info.columns, rows, info.metadata.schema), /column "u"/);
});
