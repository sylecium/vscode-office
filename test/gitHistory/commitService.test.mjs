// Parsing of git log, show-ref, show and diff output through CommitService, with a fake executor.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { build } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'office-commitservice-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const outfile = join(dir, 'commitService.cjs');
await build({
    entryPoints: ['src/gitHistory/service/commitService.ts'],
    bundle: true,
    platform: 'node',
    outfile,
    logLevel: 'error',
});
const { CommitService } = createRequire(import.meta.url)(outfile);

const SEP = '---GIT_LOG_SEPARATOR---';
const logLine = (hash, parents, author, email, date, message) =>
    [hash, parents, author, email, date, message].join(SEP);

/** Executor that answers each git command from a table keyed by its first meaningful argument. */
function fakeExecutor(outputs) {
    return {
        spawn(args, _repo, resolveValue) {
            const key = args.includes('log') ? 'log'
                : args.includes('show-ref') ? 'show-ref'
                : args.includes('show') ? 'show'
                : args.includes('--name-status') ? 'name-status'
                : args.includes('--numstat') ? 'numstat'
                : args[0];
            if (!(key in outputs)) return Promise.reject(`unexpected git command: ${args.join(' ')}`);
            return Promise.resolve(resolveValue(outputs[key]));
        },
    };
}

const request = (overrides = {}) => ({
    repo: '/repo',
    branches: ['main'],
    maxCommits: 10,
    showTags: true,
    showRemoteBranches: true,
    includeCommitsMentionedByReflogs: false,
    onlyFollowFirstParent: false,
    commitOrdering: 'date',
    remotes: ['origin'],
    hideRemotes: [],
    stashes: [],
    ...overrides,
});

const H1 = 'a'.repeat(40);
const H2 = 'b'.repeat(40);
const H3 = 'c'.repeat(40);

test('getCommits parses log lines, parents and refs', async () => {
    const service = new CommitService(fakeExecutor({
        log: [
            logLine(H1, `${H2} ${H3}`, 'Ada', 'ada@example.org', '1700000200', 'Merge branch'),
            logLine(H2, H3, 'Bob', 'bob@example.org', '1700000100', 'Fix: a | b'),
            logLine(H3, '', 'Ada', 'ada@example.org', '1700000000', 'Initial commit'),
            '',
        ].join('\n'),
        'show-ref': [
            `${H1} HEAD`,
            `${H1} refs/heads/main`,
            `${H2} refs/tags/v1`,
            `${H2} refs/tags/v1^{}`,
            `${H3} refs/remotes/origin/main`,
            `${H3} refs/remotes/origin/HEAD`,
            '',
        ].join('\n'),
        status: '',
    }));
    const data = await service.getCommits(request());

    assert.equal(data.error, null);
    assert.equal(data.head, H1);
    assert.equal(data.moreCommitsAvailable, false);
    assert.deepEqual(data.commits.map((c) => c.hash), [H1, H2, H3]);
    assert.deepEqual(data.commits[0].parents, [H2, H3]);
    assert.deepEqual(data.commits[2].parents, []);
    assert.equal(data.commits[1].message, 'Fix: a | b');
    assert.equal(data.commits[0].date, 1700000200);
    assert.deepEqual(data.commits[0].heads, ['main']);
    assert.deepEqual(data.commits[1].tags, [{ name: 'v1', annotated: false }, { name: 'v1', annotated: true }]);
    assert.deepEqual(data.commits[2].remotes, [{ name: 'origin/main', remote: 'origin' }]);
    assert.deepEqual(data.tags, ['v1']);
});

test('getCommits accepts CRLF output and flags extra commits as more available', async () => {
    const service = new CommitService(fakeExecutor({
        log: [
            logLine(H1, H2, 'Ada', 'ada@example.org', '3', 'three'),
            logLine(H2, H3, 'Ada', 'ada@example.org', '2', 'two'),
            logLine(H3, '', 'Ada', 'ada@example.org', '1', 'one'),
            '',
        ].join('\r\n'),
        'show-ref': '',
    }));
    const data = await service.getCommits(request({ maxCommits: 2 }));

    assert.equal(data.moreCommitsAvailable, true);
    assert.deepEqual(data.commits.map((c) => c.hash), [H1, H2]);
});

test('getCommits stops at a line that is not a commit record', async () => {
    const service = new CommitService(fakeExecutor({
        log: [
            logLine(H1, '', 'Ada', 'ada@example.org', '2', 'kept'),
            'warning: not a commit line',
            logLine(H2, '', 'Ada', 'ada@example.org', '1', 'dropped'),
            '',
        ].join('\n'),
        'show-ref': '',
    }));
    const data = await service.getCommits(request());

    assert.deepEqual(data.commits.map((c) => c.hash), [H1]);
});

test('getCommits reports the refs error when there are commits but show-ref fails', async () => {
    const executor = fakeExecutor({
        log: logLine(H1, '', 'Ada', 'ada@example.org', '1', 'one') + '\n',
    });
    const data = await new CommitService(executor).getCommits(request());

    assert.deepEqual(data.commits, []);
    assert.match(String(data.error), /unexpected git command/);
});

test('getCommits inserts stashes next to their base commit', async () => {
    const stashHash = 'd'.repeat(40);
    const service = new CommitService(fakeExecutor({
        log: logLine(H1, '', 'Ada', 'ada@example.org', '1', 'base') + '\n',
        'show-ref': '',
    }));
    const data = await service.getCommits(request({
        stashes: [{
            hash: stashHash, selector: 'stash@{0}', baseHash: H1, untrackedFilesHash: null,
            author: 'Ada', email: 'ada@example.org', date: 5, message: 'WIP',
        }],
    }));

    assert.deepEqual(data.commits.map((c) => c.hash), [stashHash, H1]);
    assert.deepEqual(data.commits[0].stash, { selector: 'stash@{0}', baseHash: H1, untrackedFilesHash: null });
    assert.deepEqual(data.commits[0].parents, [H1]);
});

test('getCommitDetails merges name-status and numstat, including renames and binary files', async () => {
    const details = [
        H1, H2, 'Ada', 'ada@example.org', '1700000200', 'Bob', 'bob@example.org', '1700000300', 'N', '', '',
        `Subject\n\nBody with ${SEP} inside\n`,
    ].join(SEP);
    const service = new CommitService(fakeExecutor({
        show: details,
        'name-status': ['M\tsrc/a.ts', 'A\tsrc/b.ts', 'R100\told/c.ts\tnew/c.ts', 'D\timg.png', ''].join('\n'),
        numstat: ['3\t1\tsrc/a.ts', '10\t0\tsrc/b.ts', '0\t0\told/c.ts => new/c.ts', '-\t-\timg.png', ''].join('\n'),
    }));
    const { commitDetails, error } = await service.getCommitDetails('/repo', H1, true, null);

    assert.equal(error, null);
    assert.equal(commitDetails.author, 'Ada');
    assert.equal(commitDetails.committer, 'Bob');
    assert.equal(commitDetails.committerDate, 1700000300);
    assert.deepEqual(commitDetails.parents, [H2]);
    assert.equal(commitDetails.body, `Subject\n\nBody with ${SEP} inside`);

    const byPath = Object.fromEntries(commitDetails.fileChanges.map((f) => [f.newFilePath, f]));
    assert.equal(byPath['src/a.ts'].additions, 3);
    assert.equal(byPath['src/a.ts'].deletions, 1);
    assert.equal(byPath['src/b.ts'].type, 'A');
    assert.equal(byPath['new/c.ts'].type, 'R');
    assert.equal(byPath['new/c.ts'].oldFilePath, 'old/c.ts');
    assert.equal(byPath['new/c.ts'].additions, 0);
    assert.equal(byPath['img.png'].additions, null);
    assert.equal(byPath['img.png'].deletions, null);
});

test('getCommitDetails diffs a root commit against the empty tree', async () => {
    const calls = [];
    const executor = {
        spawn(args, _repo, resolveValue) {
            calls.push(args);
            const stdout = args.includes('show')
                ? [H1, '', 'Ada', 'a@x', '1', 'Ada', 'a@x', '1', 'N', '', '', 'Root'].join(SEP)
                : '';
            return Promise.resolve(resolveValue(stdout));
        },
    };
    const { commitDetails } = await new CommitService(executor).getCommitDetails('/repo', H1, false, null);

    assert.deepEqual(commitDetails.parents, []);
    const diff = calls.find((args) => args.includes('--name-status'));
    assert.equal(diff[2], '4b825dc642cb6eb9a060e54bf8d69288fbee4904');
});
