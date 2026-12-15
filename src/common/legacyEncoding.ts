const tables = new Map<string, Map<string, number[]>>();

/** TextEncoder only does UTF-8, so the byte sequence of each character is recovered from the TextDecoder of the same label. */
function getTable(label: string) {
    let table = tables.get(label);
    if (!table) {
        table = new Map();
        const decoder = new TextDecoder(label, { fatal: true });
        const add = (bytes: number[]) => {
            try {
                const char = decoder.decode(Uint8Array.from(bytes));
                if (!table.has(char) && Array.from(char).length === 1) table.set(char, bytes);
            } catch {
                // not a valid sequence in this encoding
            }
        };
        for (let lead = 0; lead < 0x100; lead++) add([lead]);
        for (let lead = 0x81; lead < 0xff; lead++) {
            for (let trail = 0x40; trail < 0xff; trail++) add([lead, trail]);
        }
        tables.set(label, table);
    }
    return table;
}

/** Encodes text in a double-byte legacy encoding (gbk, big5, shift_jis...), writing "?" for characters it cannot represent. */
export function encodeLegacyText(text: string, label: string): Uint8Array {
    const table = getTable(label);
    return Uint8Array.from(Array.from(text, (char) => table.get(char) ?? [0x3f]).flat());
}
