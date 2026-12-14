import { promises } from 'fs';
import { basename, dirname, join } from 'path';
import * as vscode from 'vscode';
import { isWebExtensionHost } from './extensionHost';

export async function pathExists(uri: vscode.Uri): Promise<boolean> {
    try {
        await vscode.workspace.fs.stat(uri);
        return true;
    } catch {
        return false;
    }
}

export async function ensureParentDirectory(uri: vscode.Uri): Promise<void> {
    const parent = vscode.Uri.joinPath(uri, '..');
    if (await pathExists(parent)) {
        return;
    }
    await ensureParentDirectory(parent);
    await vscode.workspace.fs.createDirectory(parent);
}

export async function readUriText(uri: vscode.Uri): Promise<string> {
    const bytes = await vscode.workspace.fs.readFile(uri);
    return new TextDecoder().decode(bytes);
}

/**
 * Write through a sibling temporary file, so a failed or interrupted write never truncates the target.
 * An empty buffer is refused: it comes from a failed serialization, unless the format can legitimately be empty.
 */
export async function writeFileAtomic(uri: vscode.Uri, bytes: Uint8Array, options?: { allowEmpty?: boolean }): Promise<void> {
    const fs = vscode.workspace.fs;
    if (bytes.length === 0 && !options?.allowEmpty) {
        throw new Error(`Refusing to overwrite ${uri.path.split('/').pop()} with an empty file.`);
    }
    // A rename would replace the link itself instead of the file it points to.
    const stat = await fs.stat(uri).then(info => info, () => undefined);
    if (stat && (stat.type & vscode.FileType.SymbolicLink)) {
        await fs.writeFile(uri, bytes);
        return;
    }
    // Renaming over the document through workspace.fs leaves a custom editor dirty after its save, so local files use the OS rename.
    if (uri.scheme === 'file' && !isWebExtensionHost()) {
        await writeLocalFileAtomic(uri.fsPath, bytes);
        return;
    }
    const tmp = vscode.Uri.joinPath(uri, '..', `.${uri.path.split('/').pop()}.${crypto.randomUUID().slice(0, 8)}.tmp`);
    try {
        await fs.writeFile(tmp, bytes);
        await fs.rename(tmp, uri, { overwrite: true });
    } catch (error) {
        await fs.delete(tmp).then(undefined, () => undefined);
        throw error;
    }
}

async function writeLocalFileAtomic(target: string, bytes: Uint8Array): Promise<void> {
    const tmp = join(dirname(target), `.${basename(target)}.${crypto.randomUUID().slice(0, 8)}.tmp`);
    try {
        await promises.writeFile(tmp, bytes);
        // The temporary file is created with default permissions: keep the ones of the file it replaces.
        const mode = await promises.stat(target).then(info => info.mode & 0o7777, () => undefined);
        if (mode !== undefined) {
            await promises.chmod(tmp, mode);
        }
        await promises.rename(tmp, target);
    } catch (error) {
        await promises.rm(tmp, { force: true }).catch(() => undefined);
        throw error;
    }
}
