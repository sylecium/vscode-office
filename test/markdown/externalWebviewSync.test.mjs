import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { transformSync } from 'esbuild';

const source = readFileSync(new URL('../../src/service/markdown/externalWebviewSync.ts', import.meta.url), 'utf8');
const { code } = transformSync(source, { loader: 'ts', format: 'esm' });
const { ExternalWebviewSyncScheduler } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

test('a burst of external updates flushes once with the latest content', async () => {
    const flushes = [];
    const scheduler = new ExternalWebviewSyncScheduler(content => flushes.push(content), 30);
    scheduler.schedule('a');
    scheduler.schedule('ab');
    scheduler.schedule('abc');
    assert.deepEqual(flushes, []);
    await sleep(80);
    assert.deepEqual(flushes, ['abc']);
    scheduler.schedule('d');
    scheduler.flush();
    assert.deepEqual(flushes, ['abc', 'd']);
});
