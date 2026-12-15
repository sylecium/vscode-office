import * as vscode from 'vscode';
import { basename, extname, join, parse } from 'path';
import { Handler } from "@/common/handler";
import { i18n } from '@/common/global';
import { reopenInPlace, unsavedViewers } from '@/common/reopenEditor';
import { isUriReadOnly } from '@/common/fileReadOnly';
import { openWebLink } from '@/common/openWebLink';
import { Uri, workspace } from 'vscode';
import { writeFileAtomic } from '@/common/workspaceFs';
import { appendPdfDelta, isPdfDelta } from '@/common/pdfDelta';
import { emitFileOfficeOpen, emitVirtualOfficeOpen, isVirtualUri } from '@/provider/handlers/officeContent';
import type { OfficeDocument } from '@/provider/officeDocument';

const fileSaveTimes: Record<string, number> = {};
const INTERNAL_SAVE_CHANGE_WINDOW_MS = 1500;

export function shouldSkipFileChange(uri: Uri): boolean {
    const lastSaveTime = fileSaveTimes[uri.toString()];
    return !!(lastSaveTime && Date.now() - lastSaveTime < INTERNAL_SAVE_CHANGE_WINDOW_MS);
}

/** A revert or a reload starts from the disk, so the write that just happened must not hide it. */
export function forgetOwnSave(uri: Uri) {
    delete fileSaveTimes[uri.toString()];
}

function setDirty(uri: Uri, dirty: boolean, document?: OfficeDocument) {
    if (!dirty) {
        unsavedViewers.delete(uri.toString());
        return;
    }
    // One content change is enough for VS Code to show the document as modified.
    if (!unsavedViewers.has(uri.toString())) {
        document?.markDirty();
    }
    unsavedViewers.add(uri.toString());
    void vscode.commands.executeCommand('workbench.action.keepEditor');
}

interface SaveContent {
    bytes: Uint8Array;
    allowEmpty: boolean;
}

interface SaveRequest {
    resolve(content: SaveContent | undefined): void;
    reject(error: Error): void;
}

export function handleCommonEvent(uri: Uri, handler: Handler, options?: { skipOpen?: boolean; document?: OfficeDocument }) {
    const document = options?.document;
    let readOnly = false;
    let askingToReload = false;
    // Serialization asked by VS Code (save, save as) and waiting for the webview to answer.
    let request: SaveRequest | undefined;
    // Content of the viewer's own Save button, waiting for VS Code to call saveCustomDocument.
    let prepared: SaveContent | undefined;
    const reload = async () => {
        if (shouldSkipFileChange(uri) || askingToReload) {
            return;
        }
        if (unsavedViewers.has(uri.toString())) {
            askingToReload = true;
            const action = i18n('ext.viewer.reload');
            const choice = await vscode.window.showWarningMessage(i18n('ext.viewer.changedOnDisk', basename(uri.fsPath)), action);
            askingToReload = false;
            if (choice !== action) return;
            // Only a revert clears the modified mark of VS Code, and it works on the active editor.
            if (document && handler.panel.active) {
                await vscode.commands.executeCommand('workbench.action.files.revert');
            }
            // The revert already reloaded the viewer.
            if (!unsavedViewers.delete(uri.toString())) return;
        }
        await send();
    };
    const send = async () => {
        if (shouldSkipFileChange(uri)) {
            return;
        }
        readOnly = await isUriReadOnly(uri);
        if (isVirtualUri(uri)) {
            void emitVirtualOfficeOpen(handler, uri, extname(uri.path).toLowerCase() === '.pdf');
            return;
        }
        await emitFileOfficeOpen(handler, uri, handler.panel.webview);
    }
    // A text, the bytes pdf.js appended to the file on disk, or the whole file as an array or a typed array.
    const contentToBytes = async (content: any): Promise<Uint8Array> => {
        if (typeof content === 'string') return new TextEncoder().encode(content);
        if (isPdfDelta(content)) return appendPdfDelta(await workspace.fs.readFile(uri), content.pdfDelta);
        return new Uint8Array(content);
    };
    const events = handler
        .on("editInVSCode", async (full: boolean) => {
            if (full) {
                await reopenInPlace(uri, 'default');
            } else {
                await vscode.commands.executeCommand('vscode.openWith', uri, 'default', vscode.ViewColumn.Beside);
            }
        })
    if (!options?.skipOpen) {
        events.on("init", () => {
            setDirty(uri, false);
            void send();
        }).on("fileChange", () => { void reload(); })
    }
    const answerRequest = (content?: SaveContent, error?: Error) => {
        const pending = request;
        request = undefined;
        if (error) pending?.reject(error);
        else pending?.resolve(content);
    };
    const write = async ({ bytes, allowEmpty }: SaveContent) => {
        fileSaveTimes[uri.toString()] = Date.now();
        await writeFileAtomic(uri, bytes, { allowEmpty });
        fileSaveTimes[uri.toString()] = Date.now();
        unsavedViewers.delete(uri.toString());
        handler.emit("saveDone")
    };
    if (document) {
        // Resolves with undefined when the webview has nothing to write, and rejects when it refuses or fails.
        const requestContent = (cancellation: vscode.CancellationToken) => new Promise<SaveContent | undefined>((resolve, reject) => {
            if (request) {
                reject(new Error('A save is already in progress.'));
                return;
            }
            const pending = request = { resolve, reject };
            cancellation.onCancellationRequested(() => {
                if (request === pending) answerRequest(undefined, new Error('Save cancelled.'));
            });
            handler.emit('requestSave');
        });
        document.save = async (cancellation) => {
            const content = prepared ?? await requestContent(cancellation);
            prepared = undefined;
            if (!content) return;
            try {
                await write(content);
            } catch (error) {
                handler.emit('saveError');
                throw error;
            }
        };
        document.saveAs = async (destination, cancellation) => {
            // The bytes come from the webview in the format of the open file, so another extension would corrupt the copy.
            if (extname(destination.path).toLowerCase() !== extname(uri.path).toLowerCase()) {
                throw new Error('Use the Save As button of the viewer to save in another format.');
            }
            const content = readOnly ? undefined : await requestContent(cancellation);
            const bytes = content?.bytes ?? await workspace.fs.readFile(uri);
            await writeFileAtomic(destination, bytes, { allowEmpty: true });
        };
        // The viewers reload on an open event, the svg one answers itself.
        if (!options?.skipOpen) {
            document.revert = async () => {
                forgetOwnSave(uri);
                await send();
            };
        }
    }
    events
        .on("change", () => {
            setDirty(uri, true, document);
        })
        .on("save", async (content) => {
            let saved: SaveContent;
            try {
                saved = {
                    bytes: await contentToBytes(content),
                    allowEmpty: typeof content === 'string' || /\.(csv|tsv)$/i.test(uri.path),
                };
            } catch (error) {
                answerRequest(undefined, error as Error);
                throw error;
            }
            if (readOnly) {
                // The PDF viewer takes the bytes as they are, the others a plain array.
                handler.emit('saveAs', { content: isPdfDelta(content) ? saved.bytes : [...saved.bytes] });
                return;
            }
            if (request) {
                answerRequest(saved);
                return;
            }
            if (document && handler.panel.active) {
                // Saving through VS Code is the only way to clear its modified mark. An inactive panel is not the
                // editor the save command targets, so it keeps the direct write below.
                prepared = saved;
                await vscode.commands.executeCommand('workbench.action.files.save');
                if (!prepared) return;
                prepared = undefined;
            }
            await write(saved);
        })
        // The viewer refuses or has nothing to write: without it VS Code would wait for a save that never comes.
        .on('saveSkipped', (message?: string) => answerRequest(undefined, message ? new Error(message) : undefined))
        .on("saveAs", async (payload: { content: number[] | Uint8Array, ext?: string }) => {
            answerRequest(undefined, new Error('The file was saved under another name.'));
            const res = new Uint8Array(payload.content);
            const ext = (payload.ext ?? 'xlsx').toLowerCase();
            const { dir, name } = parse(uri.fsPath);
            const defaultFileName = `${name}.${ext}`;
            const defaultUri = uri.scheme === 'file'
                ? Uri.file(join(dir, defaultFileName))
                : Uri.joinPath(uri, '..', defaultFileName);
            const filterMap: Record<string, { label: string; exts: string[] }> = {
                xlsx: { label: 'Excel Workbook', exts: ['xlsx'] },
                xlsm: { label: 'Excel Macro-Enabled Workbook', exts: ['xlsm'] },
                xls: { label: 'Excel 97-2003 Workbook', exts: ['xls'] },
                ods: { label: 'OpenDocument Spreadsheet', exts: ['ods'] },
                csv: { label: 'CSV (Comma delimited)', exts: ['csv'] },
                parquet: { label: 'Apache Parquet', exts: ['parquet'] },
                docx: { label: 'Word Document', exts: ['docx'] },
                dotx: { label: 'Word Template', exts: ['dotx'] },
            };
            const info = filterMap[ext] ?? { label: ext.toUpperCase(), exts: [ext] };
            const target = await vscode.window.showSaveDialog({
                defaultUri,
                filters: { [info.label]: info.exts },
            });
            if (!target) return;
            fileSaveTimes[target.toString()] = Date.now();
            await workspace.fs.writeFile(target, res);
            fileSaveTimes[target.toString()] = Date.now();
            handler.emit("saveDone");
            await vscode.commands.executeCommand('vscode.openWith', target, 'cweijan.officeViewer');
        })
        .on('developerTool', () => vscode.commands.executeCommand('workbench.action.toggleDevTools'))
        .on('sponsorClick', () => { })
        .on('openSponsor', () => {
            vscode.commands.executeCommand(
                'workbench.extensions.action.showExtensionsWithIds',
                ['cweijan.vscode-database-client2'],
            );
        })
        .on('openExternal', (url: string) => {
            openWebLink(url);
        })
        .on('dispose', () => {
            answerRequest(undefined, new Error('The viewer was closed.'));
            delete fileSaveTimes[uri.toString()];
            unsavedViewers.delete(uri.toString());
        })
}
