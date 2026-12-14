import { formatModifyTime, resolveContainedPath } from '@/service/compress/archiveUtils';
import { mkdirSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { entries, list, ReadEntry } from 'tar';

function normalizeTarPath(path: string): string {
    return path.replace(/\\/g, '/').replace(/^\.\/+/, '').replace(/^\/+/, '');
}

function isTarDirectory(entry: ReadEntry): boolean {
    return entry.type === 'Directory'
        || entry.path.endsWith('/');
}

export interface TarEntryInfo {
    path: string;
    size: number;
    isDirectory: boolean;
    mtime?: Date;
}

function rememberTarEntry(listed: TarEntryInfo[], entry: ReadEntry) {
    listed.push({
        path: normalizeTarPath(entry.path),
        size: entry.size ?? 0,
        isDirectory: isTarDirectory(entry),
        mtime: entry.mtime,
    });
}

/** A path is read from disk in chunks. A buffer is the whole archive. */
export async function listTarEntries(source: Buffer | string): Promise<TarEntryInfo[]> {
    const listed: TarEntryInfo[] = [];
    if (typeof source === 'string') {
        await list({
            file: source,
            onEntry(entry) {
                rememberTarEntry(listed, entry);
            },
        });
        return listed;
    }
    for await (const entry of entries(source)) {
        rememberTarEntry(listed, entry);
    }
    return listed;
}

export function formatTarModifyTime(mtime?: Date): string | null {
    return mtime ? formatModifyTime(mtime) : null;
}

async function writeTarFile(entry: ReadEntry, destDir: string) {
    if (entry.type !== 'File') {
        return;
    }
    const path = normalizeTarPath(entry.path);
    const filePath = resolveContainedPath(destDir, path);
    const bytes = await entry.bytes();
    mkdirSync(resolve(filePath, '..'), { recursive: true });
    writeFileSync(filePath, bytes);
}

export async function extractTarEntries(source: Buffer | string, destDir: string, entryNames?: string[]): Promise<void> {
    const wanted = entryNames?.length ? new Set(entryNames.map(normalizeTarPath)) : undefined;
    const filter = wanted ? (path: string) => wanted.has(normalizeTarPath(path)) : undefined;
    if (typeof source === 'string') {
        await list({
            file: source,
            filter,
            onEntry: (entry) => writeTarFile(entry, destDir),
        });
        return;
    }
    for await (const entry of entries(source, filter ? { filter } : undefined)) {
        await writeTarFile(entry, destDir);
    }
}
