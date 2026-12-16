import { join } from 'path';
import { Worker } from 'worker_threads';
import type { ArchiveTask } from './archiveWorker';

/** The worker keeps its compiled wasm for a while, then goes so that an idle extension holds no memory for it. */
const IDLE_MS = 30_000;

interface Pending {
    resolve: (value: any) => void;
    reject: (error: Error) => void;
}

export class ArchiveTaskError extends Error {
    constructor(message: string, public readonly badPassword: boolean) {
        super(message);
    }
}

let worker: Worker | undefined;
let idleTimer: NodeJS.Timeout | undefined;
let nextId = 0;
const pending = new Map<number, Pending>();

function startWorker(): Worker {
    const started = new Worker(join(__dirname, 'archiveWorker.js'));
    started.unref();
    const fail = (error: Error) => {
        if (worker === started) worker = undefined;
        for (const request of pending.values()) request.reject(error);
        pending.clear();
    };
    started.on('message', ({ id, result, error }) => {
        const request = pending.get(id);
        pending.delete(id);
        if (error) request?.reject(new ArchiveTaskError(error.message, error.badPassword));
        else request?.resolve(result);
        if (pending.size === 0) {
            idleTimer = setTimeout(() => void started.terminate(), IDLE_MS);
            idleTimer.unref();
        }
    });
    started.on('error', fail);
    started.on('exit', () => fail(new Error('The archive worker stopped.')));
    return started;
}

export function runArchiveTask<T>(task: ArchiveTask): Promise<T> {
    clearTimeout(idleTimer);
    worker ??= startWorker();
    const id = nextId++;
    return new Promise<T>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker!.postMessage({ id, task });
    });
}
