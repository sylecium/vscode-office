import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { build } from 'esbuild';
import JSZip from 'jszip';

async function loadReplacer() {
    const dir = mkdtempSync(join(tmpdir(), 'office-tiff-'));
    const outfile = join(dir, 'docxTiff.cjs');
    try {
        await build({
            entryPoints: ['src/react/view/word/docxTiff.ts'],
            bundle: true,
            platform: 'node',
            format: 'cjs',
            outfile,
            logLevel: 'error',
        });
        return createRequire(import.meta.url)(outfile).replaceDocxTiffWithPng;
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

const replaceDocxTiffWithPng = await loadReplacer();
const png = Uint8Array.from([1, 2, 3, 4]);

async function docxWithTiff() {
    const zip = new JSZip();
    zip.file('[Content_Types].xml', `<?xml version="1.0"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Override PartName="/word/media/image1.tiff" ContentType="image/tiff"/>
</Types>`);
    zip.file('word/_rels/document.xml.rels', `<?xml version="1.0"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.tiff"/>
</Relationships>`);
    zip.file('word/media/image1.tiff', Uint8Array.from([9, 9]));
    return zip.generateAsync({ type: 'arraybuffer' });
}

test('a TIFF part becomes a PNG and the relationships follow it', async () => {
    const saved = await replaceDocxTiffWithPng(await docxWithTiff(), async () => png);
    const zip = await JSZip.loadAsync(saved);
    assert.equal(zip.file('word/media/image1.tiff'), null);
    assert.deepEqual(new Uint8Array(await zip.file('word/media/image1.png').async('arraybuffer')), png);
    const types = await zip.file('[Content_Types].xml').async('string');
    assert.match(types, /PartName="\/word\/media\/image1\.png"/);
    assert.match(types, /ContentType="image\/png"/);
    assert.match(types, /Extension="png"/);
    const rels = await zip.file('word/_rels/document.xml.rels').async('string');
    assert.match(rels, /Target="media\/image1\.png"/);
    assert.doesNotMatch(rels, /\.tiff/);
});

test('a document without TIFF is returned unchanged', async () => {
    const zip = new JSZip();
    zip.file('word/document.xml', '<w:document/>');
    const original = await zip.generateAsync({ type: 'arraybuffer' });
    const saved = await replaceDocxTiffWithPng(original, async () => png);
    assert.equal(saved, original);
});
