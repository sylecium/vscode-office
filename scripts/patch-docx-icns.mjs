// vscode-html-to-docx 1.1.3 inlines image-size. A zero-length ICNS entry never advances the cursor.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const replacements = [
    [
        'node_modules/vscode-html-to-docx/dist/html-to-docx.node.cjs',
        'for(;o<i&&o<a;)t=n(e,o),c=s(t[0]),o+=t[1],r.images.push(c);return r',
        'for(;o<i&&o<a;){if(t=n(e,o),!(t[1]>=8))break;c=s(t[0]),o+=t[1],r.images.push(c)}return r',
    ],
    [
        'node_modules/vscode-html-to-docx/dist/html-to-docx.esm.js',
        'for(;imageOffset<fileLength&&imageOffset<bufferLength;)imageHeader=readImageHeader(buffer,imageOffset),imageSize=getImageSize(imageHeader[0]),imageOffset+=imageHeader[1],result.images.push(imageSize);return result',
        'for(;imageOffset<fileLength&&imageOffset<bufferLength;){if(imageHeader=readImageHeader(buffer,imageOffset),!(imageHeader[1]>=8))break;imageSize=getImageSize(imageHeader[0]),imageOffset+=imageHeader[1],result.images.push(imageSize)}return result',
    ],
    [
        'node_modules/vscode-html-to-docx/dist/html-to-docx.umd.js',
        'for(;imageOffset<fileLength&&imageOffset<bufferLength;)imageHeader=readImageHeader(buffer,imageOffset),imageSize=getImageSize(imageHeader[0]),imageOffset+=imageHeader[1],result.images.push(imageSize);return result',
        'for(;imageOffset<fileLength&&imageOffset<bufferLength;){if(imageHeader=readImageHeader(buffer,imageOffset),!(imageHeader[1]>=8))break;imageSize=getImageSize(imageHeader[0]),imageOffset+=imageHeader[1],result.images.push(imageSize)}return result',
    ],
];

for (const [file, from, to] of replacements) {
    const path = join(root, file);
    const source = readFileSync(path, 'utf8');
    if (source.includes(to)) continue;
    if (!source.includes(from)) {
        throw new Error(`ICNS loop not found in ${file}`);
    }
    writeFileSync(path, source.replace(from, to));
}
