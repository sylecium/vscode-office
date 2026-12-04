/** Debounce max-wait factor (relative to undoDelay) for medium documents, same as the original default behavior */
export const DEFAULT_HISTORY_MAX_WAIT_FACTOR = 3;

/**
 * Huge document threshold: above it no max-wait factor applies, continuous input only resets the undoDelay timer,
 * recordHistory / save fire only after typing stops, with no forced flush due to accumulated typing time.
 */
export const HISTORY_UNLIMITED_DEFER_LENGTH = 50_000;

/** Return value of getHistoryMaxWaitFactor: debounce only, no forced flush */
export const HISTORY_UNLIMITED_DEFER_FACTOR = -1;

/** Typical Markdown size tiers (in characters, same as String.length) */
const LENGTH_SNIPPET = 800;       // sticky note, one-line memo
const LENGTH_SHORT = 2_500;       // short text, daily note
const LENGTH_README = 6_000;      // README, short blog post
const LENGTH_ARTICLE = 12_000;    // technical article
const LENGTH_CHAPTER = 20_000;    // long text, documentation chapter
const LENGTH_LARGE_PAGE = 30_000; // large single page, several sections combined

const HISTORY_MAX_WAIT_FACTOR_MIN = 1;
const HISTORY_MAX_WAIT_FACTOR_MAX = 5;

export const isUnlimitedHistoryDefer = (maxWaitFactor: number): boolean => {
    return maxWaitFactor === HISTORY_UNLIMITED_DEFER_FACTOR;
};

/**
 * Compute the debounce max-wait factor from the size of the Markdown on first load.
 * The larger the document, the higher the factor; from 50k characters, debounce only, with no max wait.
 */
export const computeHistoryMaxWaitFactor = (markdownLength: number): number => {
    // Beyond a README-sized document, full serialization is costly: never force a flush
    // while the user keeps typing, only record once they pause (undoDelay).
    if (markdownLength >= LENGTH_README || markdownLength >= HISTORY_UNLIMITED_DEFER_LENGTH) {
        return HISTORY_UNLIMITED_DEFER_FACTOR;
    }
    if (markdownLength >= LENGTH_LARGE_PAGE) {
        return HISTORY_MAX_WAIT_FACTOR_MAX;
    }
    if (markdownLength >= LENGTH_CHAPTER) {
        return 4;
    }
    if (markdownLength >= LENGTH_ARTICLE) {
        return DEFAULT_HISTORY_MAX_WAIT_FACTOR;
    }
    if (markdownLength >= LENGTH_README) {
        return 3;
    }
    if (markdownLength >= LENGTH_SHORT) {
        return 2;
    }
    if (markdownLength >= LENGTH_SNIPPET) {
        return 2;
    }
    return HISTORY_MAX_WAIT_FACTOR_MIN;
};

export const configureHistoryDeferByDocumentLength = (vditor: IVditor, markdownLength: number) => {
    vditor.documentInitialLength = markdownLength;
    vditor.historyMaxWaitFactor = computeHistoryMaxWaitFactor(markdownLength);
};

export const getHistoryMaxWaitFactor = (vditor: IVditor): number => {
    if (vditor.historyMaxWaitFactor === undefined) {
        return DEFAULT_HISTORY_MAX_WAIT_FACTOR;
    }
    return vditor.historyMaxWaitFactor;
};

/**
 * Continuous input keeps resetting the debounce.
 * Returns undoDelay while under the limit; returns 0 past maxWait to force a push to the stack.
 * Huge documents (unlimited) always return undoDelay and save only after typing stops.
 */
export const getHistoryRecordWait = (
    burstStartedAt: number,
    undoDelay: number,
    maxWaitFactor: number = DEFAULT_HISTORY_MAX_WAIT_FACTOR,
    createsUndoStep = true,
): number => {
    if (isUnlimitedHistoryDefer(maxWaitFactor)) {
        return undoDelay;
    }
    // Undo, redo and edits already in the undo stack have no step to group: tell the host at once.
    if (!createsUndoStep || maxWaitFactor <= 0) {
        return 0;
    }
    if (!burstStartedAt) {
        return undoDelay;
    }
    // Measured from the first unrecorded edit: measured from the last record, every key typed
    // after a pause would get no delay and the undo step would split in the middle of a word.
    const maxWait = undoDelay * maxWaitFactor;
    return Date.now() - burstStartedAt >= maxWait ? 0 : undoDelay;
};

const pendingIdleHistory = new WeakMap<object, number>();

type IdleWindow = Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
};

/** Cancel a history record scheduled with scheduleIdleHistory. */
export const cancelIdleHistory = (owner: object) => {
    const id = pendingIdleHistory.get(owner);
    if (id === undefined) {
        return;
    }
    const w = window as IdleWindow;
    if (w.cancelIdleCallback) {
        w.cancelIdleCallback(id);
    } else {
        window.clearTimeout(id);
    }
    pendingIdleHistory.delete(owner);
};

/** Run the (expensive) history snapshot when the main thread is idle, to not delay keystrokes. */
export const scheduleIdleHistory = (owner: object, callback: () => void) => {
    cancelIdleHistory(owner);
    const w = window as IdleWindow;
    const run = () => {
        pendingIdleHistory.delete(owner);
        callback();
    };
    const id = w.requestIdleCallback
        ? w.requestIdleCallback(run, { timeout: 300 })
        : window.setTimeout(run, 0);
    pendingIdleHistory.set(owner, id);
};
