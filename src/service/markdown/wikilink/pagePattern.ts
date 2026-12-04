import { extname } from 'path';
import { MARKDOWN_EXTENSIONS } from './constants';
import { normalizePage } from './parse';

/** Relative file names looked up directly in a given directory */
export function directFileNames(page: string): string[] {
    const base = normalizePage(page);
    const ext = extname(base).toLowerCase();
    if (ext && MARKDOWN_EXTENSIONS.includes(ext as typeof MARKDOWN_EXTENSIONS[number])) {
        return [base];
    }
    const names: string[] = [];
    for (const suffix of MARKDOWN_EXTENSIONS) {
        names.push(`${base}${suffix}`);
    }
    return names;
}

/** Glob patterns for the recursive workspace search (only the ** prefix, passed to findFiles) */
export function recursiveFindPatterns(page: string): string[] {
    const base = normalizePage(page);
    const ext = extname(base).toLowerCase();
    if (ext && MARKDOWN_EXTENSIONS.includes(ext as typeof MARKDOWN_EXTENSIONS[number])) {
        return [`**/${base}`];
    }
    const patterns: string[] = [];
    for (const suffix of MARKDOWN_EXTENSIONS) {
        patterns.push(`**/${base}${suffix}`);
    }
    return patterns;
}
