import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { build } from 'esbuild';

const { outputFiles } = await build({
    entryPoints: [new URL('../../src/common/pdfDelta.ts', import.meta.url).pathname],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
});
const { appendPdfDelta, isPdfDelta } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

const original = new Uint8Array(Buffer.from('%PDF-1.7\nbody\n%%EOF\n'));
const appended = new Uint8Array(Buffer.from('2 0 obj\n<< /Annots [] >>\nendobj\n%%EOF\n'));
const delta = (base, bytes = appended) => ({
    baseLength: base.length,
    baseDigest: createHash('sha256').update(base).digest('hex'),
    bytes,
});

test('appends the delta to the file it extends', async () => {
    const saved = await appendPdfDelta(original, delta(original));
    assert.deepEqual(Buffer.from(saved), Buffer.concat([original, appended]));
});

test('keeps the file unchanged when nothing was appended', async () => {
    const saved = await appendPdfDelta(original, delta(original, new Uint8Array()));
    assert.deepEqual(saved, original);
});

test('refuses a file of another length', async () => {
    const changed = new Uint8Array([...original, 10]);
    await assert.rejects(appendPdfDelta(changed, delta(original)), /changed on disk/);
});

test('refuses a file of the same length with other content', async () => {
    const changed = new Uint8Array(original);
    changed[10] ^= 1;
    await assert.rejects(appendPdfDelta(changed, delta(original)), /changed on disk/);
});

test('recognises the delta payload and nothing else', () => {
    assert.equal(isPdfDelta({ pdfDelta: delta(original) }), true);
    for (const content of [[1, 2], 'text', null, new Uint8Array(2), new ArrayBuffer(2)]) {
        assert.equal(isPdfDelta(content), false);
    }
});
