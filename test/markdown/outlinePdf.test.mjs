import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../../', import.meta.url));
const require = createRequire(join(root, 'package.json'));
const { PDFDocument, PDFName } = require('@cantoo/pdf-lib');

const dir = mkdtempSync(join(root, 'node_modules', '.office-outline-'));
const outfile = join(dir, 'outline.cjs');
await build({
    entryPoints: [join(root, 'src/service/markdown/outline.js')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile,
    external: ['@cantoo/pdf-lib', 'node-html-parser'],
    logLevel: 'error',
});
// The bundle sits in node_modules so that it shares the PDF library instance with this test.
const { createOutline } = require(outfile);

async function pdfWithLinks(destinations) {
    const doc = await PDFDocument.create();
    const page = doc.addPage();
    const links = destinations.map((name) => doc.context.register(doc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [0, 0, 10, 10],
        Dest: PDFName.of(name),
    })));
    page.node.set(PDFName.of('Annots'), doc.context.obj(links));
    return doc.save();
}

function readOutline(doc) {
    const titles = [];
    const outlines = doc.catalog.lookup(PDFName.of('Outlines'));
    const walk = (ref, depth) => {
        while (ref) {
            const item = doc.context.lookup(ref);
            titles.push('  '.repeat(depth) + item.get(PDFName.of('Title')).decodeText());
            const first = item.get(PDFName.of('First'));
            if (first) walk(first, depth + 1);
            ref = item.get(PDFName.of('Next'));
        }
    };
    walk(outlines.get(PDFName.of('First')), 0);
    return titles;
}

test.after(() => rmSync(dir, { recursive: true, force: true }));

test('PDF outline follows the table of contents, including nested and encoded anchors', async () => {
    const pdf = await pdfWithLinks(['intro', 'sub-a', 'chap#25202']);
    const html = '<div class="table-of-contents"><ol>'
        + '<li><a href="#intro">Intro</a><ol><li><a href="#sub-a">Sub A</a></li></ol></li>'
        + '<li><a href="#chap%202">Chap 2</a></li>'
        + '</ol></div>';
    const result = await PDFDocument.load(await createOutline(pdf, html));
    assert.deepEqual(readOutline(result), ['Intro', '  Sub A', 'Chap 2']);
});

test('PDF without table of contents keeps no outline', async () => {
    const pdf = await pdfWithLinks(['intro']);
    const result = await PDFDocument.load(await createOutline(pdf, '<p>no toc</p>'));
    assert.equal(result.catalog.lookup(PDFName.of('Outlines')), undefined);
});
