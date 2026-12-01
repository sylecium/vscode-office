import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { parseYamlProperties } = createRequire(import.meta.url)('../../src/service/markdown/yamlProperties.js');

function byKey(content) {
    return Object.fromEntries(parseYamlProperties(content).map((prop) => [prop.key, prop]));
}

test('plain front matter keeps tags, booleans and flow lists', () => {
    const props = byKey('title: Hello\ndraft: false\ntags: [a, b]\n');
    assert.equal(props.title.values[0], 'Hello');
    assert.equal(props.draft.type, 'boolean');
    assert.equal(props.draft.values[0], 'false');
    assert.equal(props.tags.type, 'tags');
    assert.deepEqual(props.tags.values, ['a', 'b']);
});

test('folded and literal block scalars keep their text', () => {
    const props = byKey(`title: Note
body: >
  hello
  world
stripped: >-
  hello
  world
code: |
  line1
  line2
`);
    assert.equal(props.body.values[0], 'hello world');
    assert.equal(props.stripped.values[0], 'hello world');
    assert.equal(props.code.values[0], 'line1\nline2');
});
