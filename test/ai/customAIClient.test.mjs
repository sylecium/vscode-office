import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { build } from 'esbuild';

const bundle = async (entry) => {
    const { outputFiles } = await build({ entryPoints: [new URL(entry, import.meta.url).pathname], bundle: true, write: false, format: 'esm' });
    return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
};
const { streamCustomAI } = await bundle('../../src/service/ai/customAIClient.ts');
const { buildPolishPrompt } = await bundle('../../src/service/ai/polishPrompt.ts');

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

/** Replaces fetch with a stub that records the request and answers with the given stream lines. */
const stubFetch = (lines) => {
    const calls = [];
    globalThis.fetch = async (url, init) => {
        calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
        return new Response(lines.join('\n'), { status: 200 });
    };
    return calls;
};

const stream = async (options, lines = []) => {
    const calls = stubFetch(lines);
    const chunks = [];
    await streamCustomAI({ prompt: 'hello', ...options, onChunk: (chunk) => chunks.push(chunk) });
    return { request: calls[0], text: chunks.join('') };
};

test('openai: chat completions endpoint, bearer key and streamed deltas', async () => {
    const { request, text } = await stream(
        { url: 'https://api.example.com/v1', apiKey: 'sk-test', model: 'm1' },
        ['data: {"choices":[{"delta":{"content":"Bon"}}]}', 'data: {"choices":[{"delta":{"content":"jour"}}]}', 'data: [DONE]'],
    );
    assert.equal(request.url, 'https://api.example.com/v1/chat/completions');
    assert.equal(request.headers.Authorization, 'Bearer sk-test');
    assert.deepEqual(request.body, { model: 'm1', messages: [{ role: 'user', content: 'hello' }], stream: true });
    assert.equal(text, 'Bonjour');
});

test('anthropic: messages endpoint, version header, x-api-key and the default model of the Claude 5 family', async () => {
    const { request, text } = await stream(
        { url: 'https://api.anthropic.com', apiKey: 'k' },
        ['event: content_block_delta', 'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"ok"}}'],
    );
    assert.equal(request.url, 'https://api.anthropic.com/v1/messages');
    assert.equal(request.headers['x-api-key'], 'k');
    assert.equal(request.headers['anthropic-version'], '2023-06-01');
    assert.equal(request.headers.Authorization, undefined);
    assert.deepEqual(request.body, {
        model: 'claude-sonnet-5-5', max_tokens: 8192, messages: [{ role: 'user', content: 'hello' }], stream: true,
    });
    assert.equal(text, 'ok');
});

test('gemini: streaming endpoint, key in the header and no stream flag in the body', async () => {
    const { request, text } = await stream(
        { url: 'https://generativelanguage.googleapis.com/v1beta', apiKey: 'g', model: 'gemini-x' },
        ['data: {"candidates":[{"content":{"parts":[{"text":"salut"}]}}]}'],
    );
    assert.equal(request.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-x:streamGenerateContent?key=g&alt=sse');
    assert.equal(request.headers['x-goog-api-key'], 'g');
    assert.deepEqual(request.body, { contents: [{ role: 'user', parts: [{ text: 'hello' }] }] });
    assert.equal(text, 'salut');
});

test('gemini: a bare host gets /v1beta', async () => {
    const { request } = await stream(
        { url: 'https://generativelanguage.googleapis.com', apiKey: 'g', model: 'gemini-x', format: 'gemini' },
        [],
    );
    assert.equal(request.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-x:streamGenerateContent?key=g&alt=sse');
});

test('ollama: local chat endpoint without key, newline-delimited JSON', async () => {
    const { request, text } = await stream(
        { url: 'http://localhost:11434' },
        ['{"message":{"content":"a"}}', '{"message":{"content":"b"}}'],
    );
    assert.equal(request.url, 'http://localhost:11434/api/chat');
    assert.equal(request.headers.Authorization, undefined);
    assert.deepEqual(request.body, { model: 'llama3.2', messages: [{ role: 'user', content: 'hello' }], stream: true });
    assert.equal(text, 'ab');
});

test('an explicit format wins over the one guessed from the URL', async () => {
    const { request } = await stream({ url: 'https://proxy.example.com', format: 'anthropic' });
    assert.equal(request.url, 'https://proxy.example.com/v1/messages');
});

test('an HTTP error carries the message of the API', async () => {
    globalThis.fetch = async () => new Response('{"error":{"message":"bad key"}}', { status: 401, statusText: 'Unauthorized' });
    await assert.rejects(streamCustomAI({ url: 'https://api.example.com', prompt: 'x', onChunk() { } }), /bad key/);
});

test('the polish prompt orders the instructions and ends with the text', () => {
    const prompt = buildPolishPrompt('# Titre', { goal: 'raccourcir', outputLanguage: 'ja_JP' });
    const lines = prompt.split('\n');
    assert.equal(lines[0], 'You are a writing assistant.');
    assert.equal(lines[2], 'Focus on: raccourcir');
    assert.equal(lines[3], 'Write the output in Japanese. Preserve the original Markdown structure and formatting.');
    assert.ok(prompt.endsWith('with no extra commentary.\n\n# Titre'));
});
