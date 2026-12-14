import * as vscode from 'vscode';
import { normalizeRepoPath } from '../util/repoPath';

const GIT_STATE_REGEX = /^(config|index|HEAD|packed-refs|refs\/stash|refs\/(heads|remotes|tags)\/.+)$/;
const IGNORED_DIRS = new Set(['node_modules', 'out', 'dist', 'build', '.next', 'target', '__pycache__', '.venv', '.cache']);
const REFRESH_DELAY_MS = 750;
// A build or install touches thousands of files: wait longer for the storm to calm down.
const BURST_EVENTS = 50;
const BURST_REFRESH_DELAY_MS = 3000;

/** Tells whether a path (relative to the repo, forward slashes) can change what the history shows. */
export function isRelevantRepoPath(relativePath: string): boolean {
    if (relativePath === '.git' || relativePath.startsWith('.git/')) {
        return GIT_STATE_REGEX.test(relativePath.slice(5)) && !relativePath.endsWith('.lock');
    }
    return !relativePath.split('/').some((segment) => IGNORED_DIRS.has(segment));
}

/**
 * Watches a Git repository for file events and invokes a debounced callback.
 */
export class RepoFileWatcher {
    private repo: string | null = null;
    private fsWatcher: vscode.FileSystemWatcher | null = null;
    private refreshTimeout: ReturnType<typeof setTimeout> | null = null;
    private muted = false;
    private resumeAt = 0;
    private pendingEvents = 0;

    constructor(private readonly repoChangeCallback: () => void) { }

    start(repo: string): void {
        if (this.fsWatcher !== null) {
            this.stop();
        }
        this.repo = repo;
        this.fsWatcher = vscode.workspace.createFileSystemWatcher(repo + '/**');
        this.fsWatcher.onDidCreate((uri) => this.refresh(uri));
        this.fsWatcher.onDidChange((uri) => this.refresh(uri));
        this.fsWatcher.onDidDelete((uri) => this.refresh(uri));
    }

    stop(): void {
        if (this.fsWatcher !== null) {
            this.fsWatcher.dispose();
            this.fsWatcher = null;
        }
        if (this.refreshTimeout !== null) {
            clearTimeout(this.refreshTimeout);
            this.refreshTimeout = null;
        }
        this.pendingEvents = 0;
        this.repo = null;
    }

    mute(): void {
        this.muted = true;
    }

    unmute(): void {
        this.muted = false;
        this.resumeAt = Date.now() + 1500;
    }

    private refresh(uri: vscode.Uri): void {
        if (this.muted || !this.repo) {
            return;
        }
        const repoPrefix = normalizeRepoPath(this.repo) + '/';
        const relativePath = normalizeRepoPath(uri.fsPath).replace(repoPrefix, '');
        if (!isRelevantRepoPath(relativePath)) {
            return;
        }
        if (Date.now() < this.resumeAt) {
            return;
        }
        if (this.refreshTimeout !== null) {
            clearTimeout(this.refreshTimeout);
        }
        this.pendingEvents++;
        const delay = this.pendingEvents > BURST_EVENTS ? BURST_REFRESH_DELAY_MS : REFRESH_DELAY_MS;
        this.refreshTimeout = setTimeout(() => {
            this.refreshTimeout = null;
            this.pendingEvents = 0;
            this.repoChangeCallback();
        }, delay);
    }
}
