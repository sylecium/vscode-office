/** What the PDF viewer sends instead of the whole file: the bytes pdf.js appended, and a proof of what they extend. */
export interface PdfDelta {
    baseLength: number;
    /** SHA-256 (hex) of the first baseLength bytes of the saved file, which pdf.js keeps unchanged. */
    baseDigest: string;
    bytes: Uint8Array;
}

export function isPdfDelta(content: unknown): content is { pdfDelta: PdfDelta } {
    return typeof content === 'object' && content !== null && 'pdfDelta' in content;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
    return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Rebuilds the saved file as the one on disk followed by the delta, or refuses when the disk file is not the one pdf.js extended. */
export async function appendPdfDelta(original: Uint8Array, delta: PdfDelta): Promise<Uint8Array> {
    if (original.length !== delta.baseLength || await sha256Hex(original) !== delta.baseDigest) {
        throw new Error('The PDF changed on disk since it was opened. Reload it before saving, otherwise the annotations would overwrite that change.');
    }
    const saved = new Uint8Array(original.length + delta.bytes.length);
    saved.set(original);
    saved.set(delta.bytes, original.length);
    return saved;
}
