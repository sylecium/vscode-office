import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { build } from 'esbuild';

const store = new Map();
globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
};
globalThis.window = { VditorI18n: {} };

const { outputFiles } = await build({
    entryPoints: [new URL('../../vditor/src/ts/util/aiKeyStore.ts', import.meta.url).pathname],
    bundle: true, write: false, format: 'esm',
});
const { setAIKeyStore, saveAIModelKey } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);

const readModels = () => JSON.parse(JSON.parse(store.get('vditor-global-settings')).aiModels);
const writeModels = (models) => store.set('vditor-global-settings', JSON.stringify({ aiModels: JSON.stringify(models) }));
const model = (id, key) => ({ id, name: id, url: 'https://api.example.com', key, model: '', format: 'auto' });

/** Host stub: keeps the keys in memory, and can hold back its answers. */
const hostStore = () => {
    const keys = new Map();
    const pending = [];
    return {
        keys, pending,
        store: (id, key) => new Promise((resolve) => pending.push(() => { keys.set(id, key); resolve(); })),
        remove: async (id) => { keys.delete(id); },
        load: async (id) => keys.get(id) ?? '',
    };
};
const flush = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => store.clear());

test('a key found in the local storage is cleared only once the host has stored it', async () => {
    writeModels([model('1', 'sk-a'), model('2', '')]);
    const host = hostStore();
    setAIKeyStore(host);
    await flush();
    assert.equal(readModels()[0].key, 'sk-a', 'still there while the host has not answered');
    host.pending.forEach((answer) => answer());
    await flush();
    assert.deepEqual(readModels().map((m) => m.key), ['', '']);
    assert.equal(host.keys.get('1'), 'sk-a');
    assert.equal(host.keys.has('2'), false);
});

test('a model saved from the interface keeps its key out of the returned model', async () => {
    const host = hostStore();
    setAIKeyStore(host);
    const saved = saveAIModelKey(model('3', 'sk-b'));
    host.pending.forEach((answer) => answer());
    await flush();
    assert.equal(saved.key, '');
    assert.equal(host.keys.get('3'), 'sk-b');
    saveAIModelKey(model('3', ''));
    assert.equal(host.keys.has('3'), false, 'an emptied key is removed from the host');
});
