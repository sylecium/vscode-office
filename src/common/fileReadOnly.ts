import { FilePermission, Uri, workspace } from 'vscode';

/** Returns true when the git scheme or the local file system marks the file read-only */
export async function isUriReadOnly(uri: Uri): Promise<boolean> {
    if (uri.scheme === 'git') {
        return true;
    }
    if (uri.scheme !== 'file') {
        return false;
    }
    try {
        const stat = await workspace.fs.stat(uri);
        if (stat.permissions != null && (stat.permissions & FilePermission.Readonly)) {
            return true;
        }
    } catch {
        return false;
    }
    return false;
}
