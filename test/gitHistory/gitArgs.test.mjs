// Values sent by the Git History webview must never be read by git as an option.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { build } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'office-gitargs-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const outfile = join(dir, 'gitArgs.cjs');
await build({
    entryPoints: ['src/gitHistory/service/gitArgs.ts'],
    bundle: true,
    platform: 'node',
    outfile,
    logLevel: 'error',
});
const {
    assertGitHash, assertGitRefName, assertGitRevision, assertGitStashSelector,
    assertNotGitOption, isUpdatableConfigKey,
} = createRequire(import.meta.url)(outfile);

test('commit hashes are hexadecimal only', () => {
    for (const hash of ['abcd', 'A1b2C3d4', 'a'.repeat(40), 'f'.repeat(64)]) {
        assert.doesNotThrow(() => assertGitHash(hash), hash);
    }
    for (const hash of ['', 'abc', 'g'.repeat(40), 'HEAD', '--output=/tmp/x', '-abcd', 'abcd ', 'a'.repeat(65), undefined, 12]) {
        assert.throws(() => assertGitHash(hash), /Invalid commit hash/, String(hash));
    }
});

test('ref names that start with a dash or hide an option are rejected', () => {
    for (const name of ['-b', '--output=/tmp/x', '--upload-pack=touch /tmp/x', '-', '--']) {
        assert.throws(() => assertGitRefName(name), /Invalid ref name/, name);
    }
});

test('ref names with control characters, spaces or git-forbidden sequences are rejected', () => {
    for (const name of ['', 'a b', 'a\tb', 'a\nb', 'a\u0000b', 'a\u007fb', 'a..b', 'a@{1}', 'a~1', 'a^', 'a:b', 'a?', 'a*', 'a[0]', 'a\\b', '/a', 'a/', 'a//b', 'a.', null, 3]) {
        assert.throws(() => assertGitRefName(name), /Invalid ref name/, JSON.stringify(name));
    }
});

test('legitimate branches, remotes and tags are accepted', () => {
    for (const name of [
        'main', 'feature/x', 'origin/feature/x', 'remotes/origin/feature/x', 'v1.2.3', 'release-1.0.0-rc.1',
        'fix_42', 'feature/a-b', 'café', '日本語/ブランチ', 'HEAD', 'origin', 'user@host',
    ]) {
        assert.doesNotThrow(() => assertGitRefName(name), name);
    }
});

test('a revision is a hash, HEAD relative to itself or a ref name', () => {
    for (const rev of ['abcd1234', 'HEAD', 'HEAD~3', 'HEAD^', 'HEAD^2', 'HEAD~1^2', 'origin/main', 'v1.0']) {
        assert.doesNotThrow(() => assertGitRevision(rev), rev);
    }
    for (const rev of ['--output=/tmp/x', '-1', 'HEAD ~1', 'HEAD~x', '']) {
        assert.throws(() => assertGitRevision(rev), /Invalid revision/, rev);
    }
});

test('stash selectors match the reflog selector format', () => {
    for (const selector of ['stash@{0}', 'refs/stash@{12}']) {
        assert.doesNotThrow(() => assertGitStashSelector(selector), selector);
    }
    for (const selector of ['stash', '--all', 'stash@{x}', 'stash@{0} --', 'refs/heads/stash@{0}']) {
        assert.throws(() => assertGitStashSelector(selector), /Invalid stash selector/, selector);
    }
});

test('free-form values only have to avoid the option syntax', () => {
    for (const value of ['https://github.com/user/repo.git', 'git@github.com:user/repo.git', '/srv/git/repo']) {
        assert.doesNotThrow(() => assertNotGitOption(value, 'remote URL'), value);
    }
    for (const value of ['--upload-pack=touch /tmp/x', '-o', 'a\nb']) {
        assert.throws(() => assertNotGitOption(value, 'remote URL'), /Invalid remote URL/, value);
    }
});

test('the webview can only write the quick sync setting', () => {
    assert.equal(isUpdatableConfigKey('gitHistory.quickSyncButton'), true);
    for (const key of ['chromiumPath', 'puppeteerArgs', 'pasterImgPath', 'gitHistory.', '', ' gitHistory.quickSyncButton', undefined, 42]) {
        assert.equal(isUpdatableConfigKey(key), false, String(key));
    }
});
