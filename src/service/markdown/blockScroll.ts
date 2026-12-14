import * as vscode from 'vscode';
import { Handler } from '@/common/handler';

const pendingBlockScroll = new Map<string, string>();
const webviewHandlers = new Map<string, Handler>();

/** Cache webviews by file path, ignoring query / fragment */
export function markdownUriKey(uri: vscode.Uri): string {
    return uri.with({ query: '', fragment: '' }).toString();
}

export function registerMarkdownWebview(uri: vscode.Uri, handler: Handler): void {
    webviewHandlers.set(markdownUriKey(uri), handler);
}

/** Another webview on the same file may have registered since: only remove the caller's own entry. */
export function unregisterMarkdownWebview(uri: vscode.Uri, handler: Handler): void {
    const key = markdownUriKey(uri);
    if (webviewHandlers.get(key) === handler) {
        webviewHandlers.delete(key);
    }
}

export function getMarkdownWebviewHandler(uri: vscode.Uri): Handler | undefined {
    return webviewHandlers.get(markdownUriKey(uri));
}

export function setPendingBlockScroll(uri: vscode.Uri, fragment: string): void {
    pendingBlockScroll.set(markdownUriKey(uri), fragment);
}

export function consumePendingBlockScroll(uri: vscode.Uri): string | undefined {
    const key = markdownUriKey(uri);
    const fragment = pendingBlockScroll.get(key);
    if (fragment) {
        pendingBlockScroll.delete(key);
    }
    return fragment;
}

export function notifyBlockScroll(uri: vscode.Uri, fragment: string): void {
    const handler = getMarkdownWebviewHandler(uri);
    if (!handler) {
        setPendingBlockScroll(uri, fragment);
        return;
    }
    setTimeout(() => {
        handler.emit('gotoBlock', fragment);
    }, 150);
}

export function broadcastToMarkdownWebviews(event: string, content?: unknown): void {
    for (const handler of webviewHandlers.values()) {
        handler.emit(event, content);
    }
}
