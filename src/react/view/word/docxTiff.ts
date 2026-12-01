import JSZip from 'jszip';

const TIFF_MEDIA = /^word\/media\/.+\.tiff?$/i;

/** Point relationships and content types at the PNG that replaced a TIFF part. */
export function rewriteDocxTiffXml(xml: string): string {
    let next = xml.replace(/<Override\b[^>]*\/>/gi, (tag) => {
        if (!/PartName="[^"]+\.tiff?"/i.test(tag)) return tag;
        return tag
            .replace(/PartName="([^"]+)\.tiff?"/i, 'PartName="$1.png"')
            .replace(/ContentType="[^"]*"/i, 'ContentType="image/png"');
    });
    next = next.replace(/Target="([^"]+)\.tiff?"/gi, 'Target="$1.png"');
    if (!/Extension="png"/i.test(next) && /<\/Types>/.test(next)) {
        next = next.replace('</Types>', '<Default Extension="png" ContentType="image/png"/></Types>');
    }
    return next;
}

/** Replace TIFF media with PNG so the browser can show it. The original buffer is returned when nothing changes. */
export async function replaceDocxTiffWithPng(
    buffer: ArrayBuffer,
    toPng: (tiff: ArrayBuffer) => Promise<Uint8Array>,
): Promise<ArrayBuffer> {
    const zip = await JSZip.loadAsync(buffer);
    const tiffs = zip.file(TIFF_MEDIA);
    if (!tiffs.length) return buffer;

    for (const file of tiffs) {
        const png = await toPng(await file.async('arraybuffer'));
        zip.file(file.name.replace(/\.tiff?$/i, '.png'), png);
        zip.remove(file.name);
    }
    const xmlFiles = zip.file(/(^|\/)\[Content_Types\]\.xml$|\.rels$/);
    for (const xmlFile of xmlFiles) {
        zip.file(xmlFile.name, rewriteDocxTiffXml(await xmlFile.async('string')));
    }
    return zip.generateAsync({ type: 'arraybuffer' });
}
