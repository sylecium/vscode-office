// Values coming from the webview end up as git arguments: none of them may be read by git as an option.
const HASH_REGEXP = /^[0-9a-fA-F]{4,64}$/;
const HEAD_RELATIVE_REGEXP = /^HEAD(?:[~^]\d*)*$/;
const STASH_SELECTOR_REGEXP = /^(?:refs\/)?stash@\{\d+\}$/;
// Same forbidden characters as `git check-ref-format`, plus whitespace and control characters.
const INVALID_REF_CHARS_REGEXP = /[\x00-\x20\x7f~^:?*[\\]/;

// Settings the Git History webview may write; anything else is ignored.
const UPDATABLE_CONFIG_KEYS: ReadonlySet<string> = new Set(['gitHistory.quickSyncButton']);

export function isUpdatableConfigKey(key: unknown): key is string {
    return typeof key === 'string' && UPDATABLE_CONFIG_KEYS.has(key);
}

export function assertGitHash(value: unknown, label = 'commit hash'): asserts value is string {
    if (typeof value !== 'string' || !HASH_REGEXP.test(value)) {
        throw new Error(`Invalid ${label}: ${describe(value)}`);
    }
}

export function assertGitRefName(value: unknown, label = 'ref name'): asserts value is string {
    if (
        typeof value !== 'string'
        || value === ''
        || value.startsWith('-')
        || value.startsWith('/')
        || value.endsWith('/')
        || value.endsWith('.')
        || value.includes('..')
        || value.includes('@{')
        || value.includes('//')
        || INVALID_REF_CHARS_REGEXP.test(value)
    ) {
        throw new Error(`Invalid ${label}: ${describe(value)}`);
    }
}

/** A commit hash, `HEAD` (optionally with `~n` / `^n`) or a ref name. */
export function assertGitRevision(value: unknown, label = 'revision'): asserts value is string {
    if (typeof value === 'string' && (HASH_REGEXP.test(value) || HEAD_RELATIVE_REGEXP.test(value))) {
        return;
    }
    assertGitRefName(value, label);
}

export function assertGitStashSelector(value: unknown): asserts value is string {
    if (typeof value !== 'string' || !STASH_SELECTOR_REGEXP.test(value)) {
        throw new Error(`Invalid stash selector: ${describe(value)}`);
    }
}

/** For free-form values such as remote URLs, which only need to stay clear of the option syntax. */
export function assertNotGitOption(value: unknown, label: string): asserts value is string {
    if (typeof value !== 'string' || value.startsWith('-') || /[\x00-\x1f\x7f]/.test(value)) {
        throw new Error(`Invalid ${label}: ${describe(value)}`);
    }
}

export function assertGitRefNames(values: ReadonlyArray<unknown> | null | undefined, label: string): void {
    for (const value of values ?? []) {
        assertGitRefName(value, label);
    }
}

function describe(value: unknown): string {
    return typeof value === 'string' ? JSON.stringify(value.slice(0, 80)) : typeof value;
}
