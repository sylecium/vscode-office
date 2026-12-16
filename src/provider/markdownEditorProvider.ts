import { adjustImgPath, getWorkspacePath } from '@/common/fileUtil';
import { basename, isAbsolute, parse, resolve } from 'path';
import * as vscode from 'vscode';
import { extensionResource, getExtensionResourceRoots, readExtensionText } from '@/common/extensionResource';
import { ensureParentDirectory } from '@/common/workspaceFs';
import { Handler } from '../common/handler';
import { Util } from '../common/util';
import { Holder } from '../service/markdown/holder';
import { MarkdownService } from '../service/markdownService';
import { Global, i18n } from '@/common/global';
import { openWikiLink } from '@/service/markdown/wikilink';
import { streamCustomAI } from '@/service/ai/customAIClient';
import { buildAIOutputLanguageInstruction } from '@/service/ai/aiOutputLanguage';
import {
    broadcastToMarkdownWebviews,
    consumePendingBlockScroll,
    markdownUriKey,
    registerMarkdownWebview,
    unregisterMarkdownWebview,
} from '@/service/markdown/blockScroll';
import { ViewerSettingsService } from '@/service/viewerSettingsService';
import { parseWebviewResourceUri } from '@/common/webviewUri';
import { diskConflictsWithEdit, MarkdownDocumentSync } from '@/service/markdown/documentSync';
import { ExternalWebviewSyncScheduler } from '@/service/markdown/externalWebviewSync';
import { openLinkedFile } from '@/service/markdown/linkedFile';
import { escapePreviewAttribute, renderInstantPreview } from '@/service/markdown/instantPreview';
import { openWebLink } from '@/common/openWebLink';
import { registerGitDiff } from '@/service/markdown/gitDiff';
import { registerMarkdownFlush, switchMarkdownEditor, unregisterMarkdownFlush } from '@/service/markdown/switchEditor';

/** Disk text with LF endings, decoded like VS Code does for this file when the host can. */
async function readDiskText(uri: vscode.Uri): Promise<string | undefined> {
    try {
        const bytes = await vscode.workspace.fs.readFile(uri);
        const text = typeof vscode.workspace.decode === 'function'
            ? await vscode.workspace.decode(bytes, { uri })
            : new TextDecoder('utf-8').decode(bytes);
        return text.replace(/\r/g, '');
    } catch {
        return undefined;
    }
}

function getRuntimePlatform(): string {
    if (typeof process !== 'undefined' && process.platform) {
        return process.platform;
    }
    return 'web';
}

export interface MarkdownEditorProviderOptions {
    isWeb?: boolean;
}

const MARKDOWN_SYNC_CONFIG_KEYS = [
    'preventMacOptionKey',
    'markdownMouseWheelZoom',
    'editMode',
    'editorTheme',
    'codeMirrorTheme',
    'mermaidTheme',
    'markdownShortcuts',
] as const;

type MarkdownSyncConfigKey = typeof MARKDOWN_SYNC_CONFIG_KEYS[number];

/**
 * support view and edit office files.
 */
export class MarkdownEditorProvider implements vscode.CustomTextEditorProvider {

    private static legacyGlobalStatePurged = false;

    private countStatus: vscode.StatusBarItem;
    private aiAbortController: AbortController | null = null;
    private aiCancellationSource: vscode.CancellationTokenSource | null = null;

    constructor(
        private context: vscode.ExtensionContext, private options: MarkdownEditorProviderOptions = {}
    ) {
        this.countStatus = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
        this.purgeLegacyGlobalState();
        MarkdownEditorProvider.registerConfigSync(this.context);
    }

    static registerConfigSync(context: vscode.ExtensionContext): void {
        if (MarkdownEditorProvider.configSyncRegistered) {
            return;
        }
        MarkdownEditorProvider.configSyncRegistered = true;
        context.subscriptions.push(
            vscode.workspace.onDidChangeConfiguration((event) => {
                const config = vscode.workspace.getConfiguration('vscode-office');
                const patch: Partial<Record<MarkdownSyncConfigKey, unknown>> = {};
                let changed = false;
                for (const key of MARKDOWN_SYNC_CONFIG_KEYS) {
                    if (event.affectsConfiguration(`vscode-office.${key}`)) {
                        patch[key] = config.get(key);
                        changed = true;
                    }
                }
                if (changed) {
                    broadcastToMarkdownWebviews('markdownConfig', patch);
                }
            }),
        );
    }

    private static configSyncRegistered = false;

    private purgeLegacyGlobalState() {
        if (MarkdownEditorProvider.legacyGlobalStatePurged) {
            return;
        }
        MarkdownEditorProvider.legacyGlobalStatePurged = true;
        const state = this.context.globalState;
        for (const key of state.keys()) {
            if (key.startsWith('scrollTop_')) {
                void state.update(key, undefined);
            }
        }
    }

    private getFolders(): vscode.Uri[] {
        if (vscode.env.uiKind === vscode.UIKind.Web) {
            return [];
        }
        const data = [];
        for (let i = 65; i <= 90; i++) {
            data.push(vscode.Uri.file(`${String.fromCharCode(i)}:/`))
        }
        return data;
    }

    private getWorkspaceUriByFileUtil(uri: vscode.Uri): vscode.Uri | undefined {
        const workspacePath = getWorkspacePath(uri);
        if (!workspacePath) {
            return undefined;
        }
        return vscode.Uri.file(workspacePath);
    }

    resolveCustomTextEditor(document: vscode.TextDocument, webviewPanel: vscode.WebviewPanel, token: vscode.CancellationToken): void | Thenable<void> {
        // console.log('schema', document.uri.scheme, document.uri.path, document.uri.query);
        const uri = document.uri;
        const webview = webviewPanel.webview;
        const folderPath = vscode.Uri.joinPath(uri, '..')
        webview.options = {
            enableScripts: true,
            localResourceRoots: [
                ...getExtensionResourceRoots(this.context),
                folderPath,
                ...(vscode.workspace.workspaceFolders?.map(folder => folder.uri) ?? []),
                vscode.Uri.file("/"),
                ...this.getFolders(),
            ],
        }
        const handler = Handler.bind(webviewPanel, uri);
        registerGitDiff(document, handler);
        void this.handleMarkdown(document, handler, folderPath);
        handler.on('developerTool', () => vscode.commands.executeCommand('workbench.action.toggleDevTools'))
    }

    private async handleMarkdown(document: vscode.TextDocument, handler: Handler, folderPath: vscode.Uri) {

        const uri = document.uri;
        const webview = handler.panel.webview;

        let content = document.getText();
        // Last content known to be on disk. An edit applied to the open document does not change it:
        // only a save, a disk read or a clean document does. Unknown while a dirty document is restored.
        let diskBaseline: string | undefined = document.isDirty ? undefined : content.replace(/\r/g, '');
        if (diskBaseline === undefined) {
            void readDiskText(uri).then(disk => { diskBaseline ??= disk; });
        }
        const contextUri = extensionResource(this.context, 'resource', 'markdown');
        const rootPath = webview.asWebviewUri(contextUri).toString();

        Holder.activeDocument = document;
        let externalDirtyWhileHidden = false;
        // `content` is the latest known text: a flush is stale once the webview has sent newer edits.
        const externalWebviewSync = new ExternalWebviewSyncScheduler(text => {
            if (text !== content) return;
            if (!handler.panel.visible) {
                externalDirtyWhileHidden = true;
                return;
            }
            handler.emit("update", text);
        });
        handler.panel.onDidChangeViewState(e => {
            Holder.activeDocument = e.webviewPanel.visible ? document : Holder.activeDocument
            if (e.webviewPanel.visible) {
                this.updateCount(content)
                this.countStatus.show()
                if (externalDirtyWhileHidden) {
                    externalDirtyWhileHidden = false;
                    handler.emit("update", content);
                }
            } else {
                this.countStatus.hide()
            }
        });

        const documentSync = new MarkdownDocumentSync(nextContent => this.updateTextDocument(document, nextContent));
        let documentSyncTimer: ReturnType<typeof setTimeout> | undefined;
        let pendingDocumentSync: string | undefined;
        let lastDiskStat: { mtime: number; size: number } | undefined;
        const flushDocumentSync = async () => {
            if (documentSyncTimer) {
                clearTimeout(documentSyncTimer);
                documentSyncTimer = undefined;
            }
            if (pendingDocumentSync === undefined) {
                return;
            }
            const nextContent = pendingDocumentSync;
            pendingDocumentSync = undefined;
            const disk = await readDiskText(uri);
            if (diskConflictsWithEdit(disk, diskBaseline, nextContent)) {
                const reload = i18n('ext.viewer.reload');
                const choice = await vscode.window.showWarningMessage(
                    i18n('ext.viewer.changedOnDisk', basename(uri.fsPath)),
                    reload,
                );
                if (choice === reload && disk !== undefined) {
                    diskBaseline = disk;
                    content = disk;
                    this.updateCount(content);
                    externalWebviewSync.schedule(disk);
                    if (document.getText().replace(/\r/g, '') !== disk) {
                        await documentSync.update(disk);
                    }
                }
                return;
            }
            await documentSync.update(nextContent);
        };
        const scheduleDocumentSync = (newContent: string) => {
            pendingDocumentSync = newContent;
            content = newContent;
            this.updateCount(content);
            if (documentSyncTimer) {
                clearTimeout(documentSyncTimer);
            }
            // Debounce to avoid triggering VS Code built-in mermaid-markdown-features
            // re-parsing on every keystroke (ANTLR token recognition errors in console).
            documentSyncTimer = setTimeout(() => void flushDocumentSync(), 400);
        };
        const flushKey = markdownUriKey(uri);
        registerMarkdownFlush(flushKey, flushDocumentSync);
        const config = vscode.workspace.getConfiguration("vscode-office");
        registerMarkdownWebview(uri, handler);
        const saveSubscription = vscode.workspace.onDidSaveTextDocument(saved => {
            if (saved.uri.toString() === uri.toString()) {
                diskBaseline = saved.getText().replace(/\r/g, '');
            }
        });
        handler.panel.onDidDispose(() => {
            saveSubscription.dispose();
            unregisterMarkdownFlush(flushKey, flushDocumentSync);
            externalWebviewSync.dispose();
            void flushDocumentSync();
            unregisterMarkdownWebview(uri, handler);
        });
        handler.on("init", async () => {
            const viewerSettings = await ViewerSettingsService.loadForWebview();
            const workspaceUri = this.getWorkspaceUriByFileUtil(uri);
            handler.emit("open", {
                content, rootPath,
                workspaceBaseUrl: workspaceUri ? webview.asWebviewUri(workspaceUri).toString().replace(/\?.+$/, '') : '',
                documentCacheId: `${uri.scheme}:${uri.toString()}`,
                pendingFragment: consumePendingBlockScroll(uri),
                shouldRestoreFocus: config.get<boolean>("restoreViewState", false),
                config: this.getMarkdownWebviewConfig(config),
                viewerSettings,
            })
            this.updateCount(content)
            this.countStatus.show()
        }).on("externalUpdate", e => {
            const updatedText = e.document.getText()?.replace(/\r/g, '');
            // A clean document matches the disk, a dirty one holds unsaved edits. VS Code reports the first change
            // of our own writeback while the document is still clean, so those events must not move the baseline.
            if (!e.document.isDirty && !documentSync.isWriting() && !documentSync.isWriteback(updatedText)) diskBaseline = updatedText;
            // A delayed writeback can arrive after the webview has already sent newer edits.
            // Echoing it back would replace the editor DOM and reset the cursor.
            if (documentSync.isWriteback(updatedText) || content == updatedText) return;
            content = updatedText;
            this.updateCount(content)
            externalWebviewSync.schedule(updatedText)
        }).on("fileChange", async () => {
            // The text document is not always reloaded when another process writes the file.
            if (pendingDocumentSync !== undefined || documentSync.isWriting()) return;
            // A save raises several change events; the file is read once per distinct modification time and size.
            const stat = await vscode.workspace.fs.stat(uri).then(info => info, () => undefined);
            if (stat && lastDiskStat?.mtime === stat.mtime && lastDiskStat.size === stat.size) return;
            const disk = await readDiskText(uri);
            if (disk === undefined) return;
            lastDiskStat = stat && { mtime: stat.mtime, size: stat.size };
            if (disk === content || documentSync.isWriteback(disk)) {
                diskBaseline = disk;
                return;
            }
            const openText = document.getText().replace(/\r/g, '');
            if (document.isDirty && openText !== disk) return;
            content = disk;
            diskBaseline = disk;
            this.updateCount(content);
            externalWebviewSync.schedule(disk);
            if (openText !== disk) await documentSync.update(disk);
        }).on("command", (command) => {
            if (command === 'office.markdown.paste') {
                vscode.commands.executeCommand(command)
            }
        }).on("openLink", async (linkUri: string) => {
            if (linkUri.startsWith('wiki:')) {
                const error = await openWikiLink(uri, linkUri);
                if (error) handler.emit('openLinkError', error);
                return;
            }
            const localUri = parseWebviewResourceUri(linkUri, uri);
            if (localUri) {
                const error = await openLinkedFile(localUri);
                if (error) handler.emit('openLinkError', error);
            } else {
                openWebLink(linkUri);
            }
        }).on("codeMirrorTheme", (theme: string) => {
            const validThemes = [
                "Auto", "default",
                "Github", "Solarized Light", "Material Light", "Quiet Light", "One Light",
                "Dracula", "Monokai", "One Dark", "Solarized Dark", "Material Dark",
            ];
            if (validThemes.includes(theme)) {
                Global.updateConfig("codeMirrorTheme", theme === "default" ? "Auto" : theme);
            }
        }).on("editorTheme", (theme: string) => {
            const validThemes = [
                "Auto", "Light", "Solarized", "Warm Light", "Dim Light",
                "One Dark", "Github Dark", "Nord", "Monokai", "Dracula",
            ];
            if (validThemes.includes(theme)) {
                Global.updateConfig("editorTheme", theme);
            }
        }).on("mermaidTheme", (theme: string) => {
            const validThemes = [
                "Auto", "Light", "Forest", "Ocean", "Sunset",
                "Dark", "Dracula", "Monokai", "Nord",
            ];
            if (validThemes.includes(theme)) {
                Global.updateConfig("mermaidTheme", theme);
            }
        }).on("editMode", (mode: string) => {
            if (mode === "wysiwyg" || mode === "ir") {
                Global.updateConfig("editMode", mode);
            }
        }).on("img", async (payload) => {
            const imgData: string = typeof payload === 'string' ? payload : payload.data;
            const ext: string = typeof payload === 'string' ? 'png' : (payload.ext || 'png');
            const imageMarkdown = await this.saveImageAndBuildMarkdown(uri, imgData, ext);
            if (imageMarkdown) {
                handler.emit('insertImageMarkdown', imageMarkdown);
            }
        }).on("insertImage", async () => {
            const files = await vscode.window.showOpenDialog({
                canSelectMany: false,
                filters: { Images: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico'] },
                title: i18n('ext.markdown.selectImage'),
            });
            if (!files || files.length === 0) return;
            const sourceUri = files[0];
            const ext = parse(sourceUri.fsPath).ext.replace('.', '').toLowerCase() || 'png';
            const fileBytes = await vscode.workspace.fs.readFile(sourceUri);
            const imageMarkdown = await this.saveImageAndBuildMarkdown(uri, fileBytes, ext);
            if (imageMarkdown) {
                handler.emit('insertImageMarkdown', imageMarkdown);
            }
        }).on("editInVSCode", async (full: boolean) => {
            if (full) {
                await switchMarkdownEditor(uri);
                return;
            }
            await flushDocumentSync();
            vscode.commands.executeCommand('vscode.openWith', uri, "default", vscode.ViewColumn.Beside);
        }).on("showInFolder", () => {
            if (vscode.env.uiKind !== vscode.UIKind.Web) {
                vscode.commands.executeCommand('revealFileInOS', uri);
            }
        }).on("save", (newContent) => {
            scheduleDocumentSync(newContent);
        }).on("doSave", async (saveContent) => {
            pendingDocumentSync = saveContent;
            content = saveContent;
            await flushDocumentSync();
            this.updateCount(content);
            vscode.commands.executeCommand('workbench.action.files.save');
        }).on("export", async (option) => {
            // The export reads the file on disk: write it completely first.
            await flushDocumentSync();
            if (document.isDirty && !await document.save()) return;
            await new MarkdownService(this.context).exportMarkdown(uri, option)
        }).on('developerTool', () => {
            vscode.commands.executeCommand('workbench.action.toggleDevTools')
        }).on('openAbout', () => {
        }).on('openExternal', (url: string) => {
            openWebLink(url);
        }).on('queryAIAvailable', () => {
            void this.notifyAIAvailable(handler);
        }).on('queryVSCodeModels', async () => {
            const lm = (vscode as any).lm;
            if (typeof lm?.selectChatModels !== 'function') {
                handler.emit('vscodeModels', []);
                return;
            }
            try {
                const models: any[] = await lm.selectChatModels();
                handler.emit('vscodeModels', (models ?? []).map((m: any) => ({
                    id: m.id,
                    name: m.name,
                    family: m.family,
                    vendor: m.vendor,
                })));
            } catch {
                handler.emit('vscodeModels', []);
            }
        }).on('aiPolish', async (payload: { markdown: string; options?: any }) => {
            await this.handleAIPolish(handler, payload.markdown, payload.options);
        }).on('aiPolishCancel', () => {
            this.cancelAIPolish();
        }).on('syncViewerSettings', async (settings) => {
            if (await ViewerSettingsService.exists()) {
                await ViewerSettingsService.writeFromVditor(settings);
            }
        }).on('editViewerSettings', async (settings) => {
            await ViewerSettingsService.createAndOpen(settings);
        })

        const basePath = Global.getConfig('workspacePathAsImageBasePath') ?
            vscode.Uri.file(getWorkspacePath(folderPath)) : folderPath;
        const baseUrl = webview.asWebviewUri(basePath).toString().replace(/\?.+$/, '').replace('https://git', 'https://file');
        const indexHtml = await readExtensionText(this.context, 'resource', 'markdown', 'index.html');
        // Filled in after buildPath, which would rewrite the document's own relative links.
        const page = indexHtml.replace("{{baseUrl}}", baseUrl)
            .replaceAll('{{cspSource}}', webview.cspSource)
            .replaceAll('{{nonce}}', crypto.randomUUID());
        webview.html = Util.buildPath(page, webview, contextUri)
            .replace('{{documentCacheId}}', () => escapePreviewAttribute(`${uri.scheme}:${uri.toString()}`))
            .replace('<!--instant-preview-->', () => renderInstantPreview(content));
    }

    private cancelAIPolish() {
        this.aiCancellationSource?.cancel();
        this.aiAbortController?.abort();
    }

    private async notifyAIAvailable(handler: Handler) {
        const lm = (vscode as any).lm;
        const available = typeof lm?.selectChatModels === 'function';
        handler.emit('aiAvailable', available);
    }

    private buildPolishPrompt(markdown: string, options?: any): string {
        const parts: string[] = [];
        parts.push('You are a writing assistant.');
        if (options?.prompt) {
            parts.push(options.prompt);
        } else {
            parts.push('Polish the following Markdown text: improve clarity, fix grammar, and enhance readability.');
        }
        if (options?.goal) {
            parts.push(`Focus on: ${options.goal}`);
        }
        parts.push(buildAIOutputLanguageInstruction(options?.outputLanguage, options?.uiLanguage));
        parts.push('Return ONLY the polished Markdown with no extra commentary.\n\n' + markdown);
        return parts.join('\n');
    }

    private async handleAIPolish(handler: Handler, markdown: string, options?: any) {
        const engine = options?.engine ?? 'vscode';

        this.cancelAIPolish();
        this.aiCancellationSource = new vscode.CancellationTokenSource();
        this.aiAbortController = new AbortController();

        if (engine === 'custom') {
            await this.handleCustomAIPolish(handler, markdown, options);
            return;
        }

        const lm = (vscode as any).lm;
        if (typeof lm?.selectChatModels !== 'function') {
            vscode.window.showWarningMessage(i18n('ext.markdown.aiRequiresVscode'));
            handler.emit('aiPolishResult', markdown);
            return;
        }
        try {
            let model: any;
            if (options?.vscodeModelId) {
                const all: any[] = await lm.selectChatModels();
                model = all?.find((m: any) => m.id === options.vscodeModelId);
            }
            if (!model) {
                let models: any[] = await lm.selectChatModels({ family: 'gpt-4o' });
                if (!models || models.length === 0) {
                    models = await lm.selectChatModels();
                }
                if (!models || models.length === 0) {
                    vscode.window.showWarningMessage(i18n('ext.markdown.noAiModel'));
                    handler.emit('aiPolishEnd');
                    return;
                }
                model = models[0];
            }
            const LanguageModelChatMessage = (vscode as any).LanguageModelChatMessage;
            const messages = [LanguageModelChatMessage.User(this.buildPolishPrompt(markdown, options))];
            const token = this.aiCancellationSource.token;
            const response = await model.sendRequest(messages, {}, token);
            for await (const chunk of response.text) {
                if (token.isCancellationRequested) break;
                handler.emit('aiPolishChunk', chunk);
            }
            if (!token.isCancellationRequested) {
                handler.emit('aiPolishEnd');
            }
        } catch (err: any) {
            if (this.aiCancellationSource?.token.isCancellationRequested) return;
            vscode.window.showErrorMessage(i18n('ext.markdown.aiPolishFailed', String(err?.message ?? err)));
            handler.emit('aiPolishEnd');
        }
    }

    private async handleCustomAIPolish(handler: Handler, markdown: string, options: any) {
        const url = options?.customUrl?.trim();
        if (!url) {
            vscode.window.showWarningMessage(i18n('ext.markdown.customAiUrlRequired'));
            handler.emit('aiPolishResult', markdown);
            return;
        }
        try {
            await streamCustomAI({
                url,
                apiKey: options?.customKey?.trim(),
                model: options?.customModel?.trim(),
                format: options?.customApiFormat,
                prompt: this.buildPolishPrompt(markdown, options),
                signal: this.aiAbortController?.signal,
                onChunk: (chunk: string) => {
                    handler.emit('aiPolishChunk', chunk);
                },
            });
            handler.emit('aiPolishEnd');
        } catch (err: any) {
            if (err?.name === 'AbortError') return;
            vscode.window.showErrorMessage(i18n('ext.markdown.customAiPolishFailed', String(err?.message ?? err)));
            handler.emit('aiPolishEnd');
        }
    }

    private getMarkdownWebviewConfig(configuration: vscode.WorkspaceConfiguration) {
        const markdownConfiguration = vscode.workspace.getConfiguration("markdown");
        return {
            editMode: configuration.get<string>("editMode", "wysiwyg"),
            editorTheme: configuration.get<string>("editorTheme", "Auto"),
            codeMirrorTheme: configuration.get<string>("codeMirrorTheme", "Auto"),
            mermaidTheme: configuration.get<string>("mermaidTheme", "Auto"),
            preventMacOptionKey: configuration.get<boolean>("preventMacOptionKey", true),
            markdownMouseWheelZoom: configuration.get<boolean>("markdownMouseWheelZoom", true),
            markdownShortcuts: configuration.get<Record<string, string>>("markdownShortcuts", {}),
            markdown: {
                math: {
                    macros: markdownConfiguration.get<Record<string, string>>("math.macros", {}),
                },
            },
            language: vscode.env.language,
            isWeb: this.options.isWeb,
            isDev: this.context.extensionMode === vscode.ExtensionMode.Development,
        };
    }

    private async saveImageAndBuildMarkdown(
        documentUri: vscode.Uri,
        imageData: string | Uint8Array,
        ext: string,
    ): Promise<string | undefined> {
        const safeExt = String(ext).replace(/[^A-Za-z0-9]/g, '') || 'png';
        const { relPath, fullPath } = adjustImgPath(documentUri, safeExt);
        const imagePath = isAbsolute(fullPath) ? fullPath : `${resolve(documentUri.fsPath, "..")}/${relPath}`.replace(/\\/g, "/");
        const imageUri = vscode.Uri.file(imagePath);
        await ensureParentDirectory(imageUri);
        const bytes = typeof imageData === 'string'
            ? Uint8Array.from(Buffer.from(imageData, 'binary'))
            : imageData;
        await vscode.workspace.fs.writeFile(imageUri, bytes);
        const fileName = parse(relPath).name;
        const adjustRelPath = await MarkdownService.imgExtGuide(imagePath, relPath);
        return `![${fileName}](${adjustRelPath})`;
    }

    private updateCount(content: string) {
        let lines = 1;
        for (let i = 0; i < content.length; i++) {
            const code = content.charCodeAt(i);
            if (code === 10) {
                lines++;
            } else if (code === 13) {
                lines++;
                if (content.charCodeAt(i + 1) === 10) i++;
            }
        }
        this.countStatus.text = i18n('ext.markdown.statusBar', String(lines), String(content.length))
    }

    /**
     * Apply only the changed region instead of replacing the whole document:
     * VS Code then re-tokenizes and notifies listeners for a small range only.
     */
    private updateTextDocument(document: vscode.TextDocument, content: string) {
        const oldText = document.getText();
        const normalized = content.replace(/\r/g, '');
        const newText = document.eol === vscode.EndOfLine.CRLF ? normalized.replace(/\n/g, '\r\n') : normalized;
        if (oldText === newText) {
            return Promise.resolve(true);
        }
        const maxPrefix = Math.min(oldText.length, newText.length);
        let prefix = 0;
        while (prefix < maxPrefix && oldText.charCodeAt(prefix) === newText.charCodeAt(prefix)) prefix++;
        // Never split a CRLF pair.
        if (prefix > 0 && oldText.charCodeAt(prefix - 1) === 13) prefix--;
        let suffix = 0;
        const maxSuffix = maxPrefix - prefix;
        while (suffix < maxSuffix
            && oldText.charCodeAt(oldText.length - 1 - suffix) === newText.charCodeAt(newText.length - 1 - suffix)) suffix++;
        if (suffix > 0 && oldText.charCodeAt(oldText.length - suffix) === 10
            && oldText.charCodeAt(oldText.length - suffix - 1) === 13) suffix--;
        const range = new vscode.Range(document.positionAt(prefix), document.positionAt(oldText.length - suffix));
        const edit = new vscode.WorkspaceEdit();
        edit.replace(document.uri, range, newText.slice(prefix, newText.length - suffix));
        return vscode.workspace.applyEdit(edit);
    }

}
