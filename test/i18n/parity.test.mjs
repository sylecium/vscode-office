import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { transformSync } from 'esbuild';

const root = new URL('../../', import.meta.url);
const languages = ['de', 'es', 'fr', 'ja', 'ko', 'pt-br', 'ru', 'zh-cn', 'zh-tw'];

const flatten = (tree, prefix = '') => Object.entries(tree).flatMap(([key, value]) =>
    value && typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [[`${prefix}${key}`, value]]);

const loadMessages = async (language) => {
    const source = readFileSync(new URL(`src/react/i18n/messages/${language}.ts`, root), 'utf8');
    const { code } = transformSync(source, { loader: 'ts', format: 'esm' });
    const module = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
    return Object.fromEntries(flatten(module.default));
};

const readJson = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));

const compare = (reference, other) => ({
    missing: Object.keys(reference).filter((key) => !(key in other)),
    unknown: Object.keys(other).filter((key) => !(key in reference)),
});

const english = await loadMessages('en');
const manifest = readJson('package.json');
const nlsKeys = (text) => [...JSON.stringify(text).matchAll(/"%([^%"]+)%"/g)].map((match) => match[1]);

for (const language of languages) {
    test(`webview messages: ${language} has the same keys as en`, async () => {
        const { missing, unknown } = compare(english, await loadMessages(language));
        assert.deepEqual({ missing, unknown }, { missing: [], unknown: [] });
    });

    test(`manifest and runtime messages: package.nls.${language}.json has the same keys as package.nls.json`, () => {
        const { missing, unknown } = compare(readJson('package.nls.json'), readJson(`package.nls.${language}.json`));
        assert.deepEqual({ missing, unknown }, { missing: [], unknown: [] });
    });
}

test('every %key% of package.json exists in the base package.nls.json', () => {
    const base = readJson('package.nls.json');
    const missing = [...new Set(nlsKeys(manifest))].filter((key) => !(key in base));
    assert.deepEqual(missing, []);
});
