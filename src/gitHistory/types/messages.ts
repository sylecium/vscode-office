import type {
    GitCommitData, GitCommitDetailsData, GitCommitStash, GitRepoExtras, GitRepoInfo, LoadRepositoryRequest,
} from './git';
import type { GitActionPayload, GitActionResult } from './gitActions';
import type { GitRemoteDetail, RemoteActionPayload, RemoteWebUrl } from './repoConfig';

export interface LoadRepoInfoPayload {
    readonly repo: string;
    readonly showRemoteBranches: boolean;
    readonly showStashes: boolean;
}

export interface LoadCommitsPayload {
    readonly repo: string;
    readonly branches: ReadonlyArray<string> | null;
    readonly maxCommits: number;
    readonly showTags: boolean;
    readonly showRemoteBranches: boolean;
    readonly includeCommitsMentionedByReflogs: boolean;
    readonly onlyFollowFirstParent: boolean;
    readonly commitOrdering: 'date' | 'author-date' | 'topo';
    readonly remotes: ReadonlyArray<string>;
    readonly hideRemotes: ReadonlyArray<string>;
    readonly stashes: ReadonlyArray<import('./git').GitStash>;
    readonly author?: string;
    readonly searchValue?: string;
    readonly relPath?: string;
}

export interface CommitDetailsPayload {
    readonly repo: string;
    readonly commitHash: string;
    readonly hasParents: boolean;
    readonly stash?: GitCommitStash | null;
}

export interface RepositoryLoadedPayload {
    readonly repoInfo: GitRepoInfo;
    readonly commitData: GitCommitData;
    readonly relPath?: string | null;
}

interface PullRequest {
    repo: string;
    branch: string;
    remote: string;
    noFastForward?: boolean;
    squash?: boolean;
}

/** Événements envoyés par la webview, traités par l'extension. */
export interface GitHistoryExtensionEvents {
    ready: undefined;
    loadRepository: LoadRepositoryRequest;
    loadRepoInfo: LoadRepoInfoPayload;
    loadCommits: LoadCommitsPayload;
    commitDetails: CommitDetailsPayload;
    refresh: undefined;
    fetch: { repo: string };
    pull: PullRequest;
    push: { repo: string; branch: string; remote: string; remotes?: string[]; force?: boolean };
    quickSync: PullRequest & { commitMessage: string };
    loadRepoConfig: { repo: string };
    remoteAction: RemoteActionPayload;
    openRemote: { url: string };
    queryRemoteWebUrls: { repo: string };
    gitAction: GitActionPayload;
    saveFileHistorySplitLayout: { layout: 'vertical' | 'horizontal' };
    updateConfig: { key: string; value: unknown };
    openExternal: string;
    editorLayoutSingle: undefined;
}

/** Événements envoyés par l'extension, traités par la webview. */
export interface GitHistoryWebviewEvents {
    repos: { repos: ReadonlyArray<string> };
    refresh: { repos: ReadonlyArray<string> };
    openRepo: { repo: string; repos?: ReadonlyArray<string> };
    viewColumn: { viewColumn: number };
    repositoryLoaded: RepositoryLoadedPayload;
    repoInfo: GitRepoInfo;
    repoExtras: GitRepoExtras;
    commits: GitCommitData;
    commitDetails: GitCommitDetailsData;
    error: string;
    fetch: { error: string | null };
    pull: { error: string | null };
    push: { error: string | null; cancelled: boolean };
    quickSync: { error: string | null };
    repoConfig: { remotes: GitRemoteDetail[] };
    remoteActionResult: { error: string | null; cancelled: boolean; refresh: boolean };
    remoteWebUrls: { repo: string; remoteWebUrls: ReadonlyArray<RemoteWebUrl> };
    gitActionResult: GitActionResult;
}
