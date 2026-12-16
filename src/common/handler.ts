import * as vscode from 'vscode';
import { SimpleEventEmitter } from "./simpleEventEmitter";
import { WebviewPanel } from "vscode";
import { Output } from "./Output";
import type { EmitArgs, EventMap } from "./messageTypes";

/**
 * `In` décrit les événements reçus de la webview, `Out` ceux qui lui sont envoyés.
 * Sans paramètres, tout nom d'événement et tout contenu sont acceptés.
 */
export class Handler<In extends EventMap = EventMap, Out extends EventMap = EventMap> {

    private isEnd: boolean;
    constructor(public panel: WebviewPanel, private eventEmitter: SimpleEventEmitter) { }

    on<K extends keyof In & string>(event: K, callback: (content: In[K]) => any | Promise<any>): this {
        this.eventEmitter.on(event, async (content: unknown) => {
            try {
                await callback(content as In[K])
            } catch (error) {
                Output.debug(error)
                const message = error instanceof Error ? error.message : String(error);
                vscode.window.showErrorMessage(message);
                if (event === 'save' || event === 'saveAs') {
                    (this as Handler).emit('saveError');
                }
            }
        })
        return this;
    }

    emit<K extends keyof Out & string>(event: K, ...[content]: EmitArgs<Out, K>) {
        if (this.isEnd) return this;
        this.panel.webview.postMessage({ type: event, content })
        return this;
    }

    public static bind<In extends EventMap = EventMap, Out extends EventMap = EventMap>(panel: WebviewPanel, uri: vscode.Uri): Handler<In, Out> {
        const eventEmitter = new SimpleEventEmitter();

        const fileWatcher = Handler.createFileWatcher(uri);
        fileWatcher?.onDidChange(e => {
            eventEmitter.emit("fileChange", e)
        })

        const changeDocumentSubscription = vscode.workspace.onDidChangeTextDocument(e => {
            if (e.document.uri.toString() === uri.toString() && e.contentChanges.length > 0) {
                eventEmitter.emit("externalUpdate", e)
            }
        });
        const handle = new Handler<In, Out>(panel, eventEmitter)
        panel.onDidDispose(() => {
            handle.isEnd = true;
            fileWatcher?.dispose()
            changeDocumentSubscription.dispose()
            eventEmitter.emit("dispose")
        });

        // bind from webview
        panel.webview.onDidReceiveMessage((message) => {
            eventEmitter.emit(message.type, message.content)
        })
        return handle;
    }

    private static createFileWatcher(uri: vscode.Uri): vscode.FileSystemWatcher | undefined {
        const folder = vscode.workspace.getWorkspaceFolder(uri);
        if (folder) {
            const relativePath = vscode.workspace.asRelativePath(uri, false);
            return vscode.workspace.createFileSystemWatcher(
                new vscode.RelativePattern(folder, relativePath)
            );
        }
        if (uri.scheme === 'file') {
            return vscode.workspace.createFileSystemWatcher(uri.fsPath);
        }
        return undefined;
    }

}
