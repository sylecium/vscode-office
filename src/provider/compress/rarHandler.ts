import { Output } from "@/common/Output";
import { Handler } from "@/common/handler";
import { buildFileTree } from '@/service/compress/fileTree';
import { planExtractTarget, resolveContainedPath, revealExtractResult } from '@/service/compress/archiveUtils';
import prettyBytes from "@/service/zip/pretty-bytes";
import { ArchiveTaskError, runArchiveTask } from '@/service/compress/archiveWorkerClient';
import type { RarListing, RarSource } from '@/service/compress/archiveWorker';
import { mkdirSync } from "fs";
import { basename } from "path";
import { i18n } from '@/common/global';
import { Uri, commands, window, workspace } from "vscode";
import { handlerCommonDecompress } from "./decompressHandler";

const readSource = async (uri: Uri): Promise<RarSource> => uri.scheme === 'file' ? uri.fsPath : workspace.fs.readFile(uri);

function applyPassword(current: string | undefined, input?: string) {
    return input !== undefined ? (input.trim() || undefined) : current;
}

export async function handleRar(uri: Uri, handler: Handler) {
    const decompressPath = handlerCommonDecompress(uri, handler);
    let archivePassword: string | undefined;

    handler.on('init', async () => {
        const { entries, encrypted, archiveSize } = await runArchiveTask<RarListing>({ kind: 'rarList', source: await readSource(uri), password: archivePassword });
        const { files, folderMap, filePaths } = buildFileTree(entries);

        handler.emit('encrypted', encrypted);
        handler.emit('size', prettyBytes(archiveSize));
        handler.emit('extension', 'rar');
        handler.emit('data', {
            files,
            folderMap,
            fileName: basename(uri.fsPath)
        });

        handler.on('openPath', async (payload) => {
            const entry = payload?.entry ?? payload;
            const { entryName, isDirectory } = entry;
            archivePassword = applyPassword(archivePassword, payload?.password);

            if (isDirectory) {
                handler.emit('openDir', entryName);
                return;
            }
            if (encrypted && !archivePassword) return;

            await commands.executeCommand('workbench.action.keepEditor');
            const tempPath = resolveContainedPath(decompressPath, entryName);
            const success = await extractFiles(uri, decompressPath, [entryName], archivePassword);
            if (success) {
                commands.executeCommand('vscode.open', Uri.file(tempPath));
            } else if (archivePassword && encrypted) {
                archivePassword = undefined;
                handler.emit('passwordError');
            }
        }).on('autoExtract', async (inputPassword?: string) => {
            archivePassword = applyPassword(archivePassword, inputPassword);
            if (encrypted && !archivePassword) return;

            window.showInformationMessage(i18n('ext.compress.startExtract'));
            const plan = planExtractTarget(uri.fsPath, filePaths);
            if (plan.createSubfolder) {
                mkdirSync(plan.targetDir, { recursive: true });
            }
            const success = await extractFiles(uri, plan.targetDir, filePaths, archivePassword);
            if (success) {
                window.showInformationMessage(i18n('ext.compress.extractSuccess'));
                await revealExtractResult(plan, filePaths);
            } else if (archivePassword && encrypted) {
                archivePassword = undefined;
                handler.emit('passwordError');
            }
        });
    });
}

async function extractFiles(uri: Uri, targetPath: string, files: string[], password?: string) {
    try {
        await runArchiveTask({ kind: 'rarExtract', source: await readSource(uri), password, files, targetPath });
        return true;
    } catch (err) {
        Output.debug(err);
        if (err instanceof ArchiveTaskError && err.badPassword) {
            window.showErrorMessage(i18n('ext.compress.wrongPassword'));
        } else {
            window.showErrorMessage((err as Error).message);
        }
        return false;
    }
}
