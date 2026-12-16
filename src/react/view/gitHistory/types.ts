import type * as Shared from '../../../gitHistory/types/git';

/** Le côté extension déclare ses modèles en lecture seule, la vue les range dans des états React modifiables. */
export type Writable<T> = T extends ReadonlyArray<infer U>
    ? Writable<U>[]
    : T extends object ? { -readonly [K in keyof T]: Writable<T[K]> } : T;

export type GitCommit = Writable<Shared.GitCommit>;
export type GitCommitData = Writable<Shared.GitCommitData>;
export type GitCommitDetails = Writable<Shared.GitCommitDetails>;
export type GitCommitRemote = Writable<Shared.GitCommitRemote>;
export type GitCommitStash = Writable<Shared.GitCommitStash>;
export type GitCommitTag = Writable<Shared.GitCommitTag>;
export type GitFileChange = Writable<Shared.GitFileChange>;
export type GitRepoExtras = Writable<Shared.GitRepoExtras>;
export type GitRepoInfo = Writable<Shared.GitRepoInfo>;
export type GitStash = Writable<Shared.GitStash>;
export type { GitRemoteDetail } from '../../../gitHistory/types/repoConfig';

export interface GitHistoryInitPayload {
    repos: string[];
    initialRepo: string | null;
    preferredRepo?: string | null;
    filePath?: string | null;
    fileName?: string | null;
    relPath?: string | null;
    fileHistorySplitLayout?: 'vertical' | 'horizontal';
    viewColumn?: number;
}
