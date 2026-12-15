import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';

const { outputFiles } = await build({
    entryPoints: [new URL('../../src/common/legacyEncoding.ts', import.meta.url).pathname],
    bundle: true,
    write: false,
    format: 'esm',
});
const { encodeLegacyText } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

// iconv-lite was the reference implementation, kept here as a comparison while it is installed.
const iconv = await import('iconv-lite').then((module) => module.default, () => null);

const hex = (bytes) => Buffer.from(bytes).toString('hex');

test('gbk output matches known byte sequences', () => {
    const expected = {
        'abc 123': '61626320313233',
        '中文，。': 'd6d0cec4a3aca1a3',
        'é№☆—': 'a8a6a1eda1eea1aa',
        '€': '80',
        'a?b': '613f62',
    };
    for (const [text, bytes] of Object.entries(expected)) {
        assert.equal(hex(encodeLegacyText(text, 'gbk')), bytes, text);
    }
});

test('characters gbk cannot represent become a single question mark', () => {
    assert.equal(hex(encodeLegacyText('a😀b', 'gbk')), '613f62');
    assert.equal(hex(encodeLegacyText('￿', 'gbk')), '3f');
});

test('every gbk byte sequence survives decoding and encoding', () => {
    const decoder = new TextDecoder('gbk', { fatal: true });
    let checked = 0;
    for (let lead = 0x81; lead < 0xff; lead++) {
        for (let trail = 0x40; trail < 0xff; trail++) {
            let char;
            try {
                char = decoder.decode(Uint8Array.of(lead, trail));
            } catch {
                continue;
            }
            assert.equal(decoder.decode(encodeLegacyText(char, 'gbk')), char);
            checked++;
        }
    }
    assert.ok(checked > 23000);
});

test('other double-byte encodings round-trip their own text', () => {
    for (const [label, text] of [['big5', '中文，。'], ['shift_jis', 'こんにちは、世界'], ['euc-kr', '한국어']]) {
        assert.equal(new TextDecoder(label).decode(encodeLegacyText(text, label)), text, label);
    }
});

// The only characters iconv-lite's cp936 table maps differently from the standard GBK table:
// private-use code points (U+E78D..U+E864, U+E7C7) and the standard code points they stand for.
const knownGbkDifferences = (cp) =>
    (cp >= 0x9fb4 && cp <= 0x9fbb) || (cp >= 0xe78d && cp <= 0xe796) || cp === 0xe7c7 ||
    [0xe81e, 0xe826, 0xe82b, 0xe82c, 0xe832, 0xe843, 0xe854, 0xe864].includes(cp) ||
    (cp >= 0xfe10 && cp <= 0xfe19);

test('gbk encoding equals iconv-lite for every BMP character except the known private-use differences', { skip: !iconv }, () => {
    let compared = 0;
    for (let cp = 0; cp <= 0xffff; cp++) {
        if (cp >= 0xd800 && cp <= 0xdfff) continue;
        const char = String.fromCodePoint(cp);
        const expected = hex(iconv.encode(char, 'gbk'));
        const actual = hex(encodeLegacyText(char, 'gbk'));
        if (expected === actual) {
            compared++;
        } else {
            assert.ok(knownGbkDifferences(cp), `U+${cp.toString(16)}: iconv ${expected}, now ${actual}`);
        }
    }
    assert.ok(compared > 63000);
    for (const text of ['Hello, 世界!', 'ＡＢＣ，１２３', '😀𠀀', 'mixed é中ß☆\n\t']) {
        assert.equal(hex(encodeLegacyText(text, 'gbk')), hex(iconv.encode(text, 'gbk')), text);
    }
});

test('gbk decoding equals iconv-lite except where iconv-lite returns a private-use character', { skip: !iconv }, () => {
    const decoder = new TextDecoder('gbk');
    for (let byte = 0; byte < 0x100; byte++) {
        const bytes = Uint8Array.of(byte);
        assert.equal(decoder.decode(bytes), iconv.decode(Buffer.from(bytes), 'gbk'), `byte ${byte}`);
    }
    for (let lead = 0x81; lead < 0xff; lead++) {
        for (let trail = 0x40; trail < 0xff; trail++) {
            const bytes = Uint8Array.of(lead, trail);
            const reference = iconv.decode(Buffer.from(bytes), 'gbk');
            if (!/[\ue000-\uf8ff]/.test(reference)) {
                assert.equal(decoder.decode(bytes), reference, `${lead.toString(16)}${trail.toString(16)}`);
            }
        }
    }
});
