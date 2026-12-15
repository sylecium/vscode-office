import { isAbsolute, relative, resolve, sep } from 'path';

export function resolveContainedPath(baseDir: string, entryPath: string): string {
    const base = resolve(baseDir);
    const target = resolve(base, entryPath.replace(/\\/g, '/'));
    const rel = relative(base, target);
    if (rel === '' || rel === '.') {
        return target;
    }
    if (isAbsolute(rel)) {
        throw new Error(`Unsafe archive entry path: ${entryPath}`);
    }
    for (const segment of rel.split(sep)) {
        if (segment === '..') {
            throw new Error(`Unsafe archive entry path: ${entryPath}`);
        }
    }
    return target;
}
