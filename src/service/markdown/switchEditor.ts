import * as vscode from 'vscode';
import { markdownUriKey } from './blockScroll';
import { markdownSwitchTarget, nativeMarkdownEditor, switchFileUri } from './switchTarget';

const flushers = new Map<string, () => Promise<void>>();
let reopenActiveCommand: boolean | undefined;

export function registerMarkdownFlush(key: string, flush: () => Promise<void>): void {
    flushers.set(key, flush);
}

export function unregisterMarkdownFlush(key: string, flush: () => Promise<void>): void {
    if (flushers.get(key) === flush) {
        flushers.delete(key);
    }
}

function tabResource(tab: vscode.Tab): vscode.Uri | undefined {
    const input = tab.input;
    if (input instanceof vscode.TabInputText || input instanceof vscode.TabInputCustom) return input.uri;
    if (input && typeof input === 'object' && 'uri' in input && input.uri instanceof vscode.Uri) return input.uri;
    return undefined;
}

function tabEditorType(tab: vscode.Tab): string | undefined {
    const input = tab.input;
    if (input instanceof vscode.TabInputText) return 'default';
    if (input instanceof vscode.TabInputCustom) return input.viewType;
    return undefined;
}

async function hasReopenActiveCommand(): Promise<boolean> {
    if (reopenActiveCommand === undefined) {
        const commands = await vscode.commands.getCommands(false);
        reopenActiveCommand = commands.includes('reopenActiveEditorWith');
    }
    return reopenActiveCommand;
}

function sameFile(tab: vscode.Tab, key: string): boolean {
    const resource = tabResource(tab);
    return resource !== undefined && markdownUriKey(resource) === key;
}

function tabsForFile(key: string): vscode.Tab[] {
    const tabs: vscode.Tab[] = [];
    for (const group of vscode.window.tabGroups.all) {
        for (const tab of group.tabs) {
            if (sameFile(tab, key)) tabs.push(tab);
        }
    }
    return tabs;
}

function findStaleTab(tabs: vscode.Tab[], previousType: string | undefined, target: string, viewColumn: vscode.ViewColumn): vscode.Tab | undefined {
    const ordered = [
        ...tabs.filter(tab => tab.group.viewColumn === viewColumn),
        ...tabs.filter(tab => tab.group.viewColumn !== viewColumn),
    ];
    return ordered.find(tab => {
        const type = tabEditorType(tab);
        if (previousType === undefined) return !tab.isActive && type !== target;
        return type === previousType;
    });
}

// shortcut: Cursor 3.32 has no reopenActiveEditorWith, open then close the old tab. Remove when that command exists.
async function openThenClosePrevious(uri: vscode.Uri, previousType: string | undefined, target: string): Promise<void> {
    const key = markdownUriKey(uri);
    const document = vscode.workspace.textDocuments.find(doc => markdownUriKey(doc.uri) === key);
    if (document?.isDirty && !await document.save()) return;
    const stillActive = vscode.window.tabGroups.activeTabGroup.activeTab;
    const stillResource = stillActive ? tabResource(stillActive) : undefined;
    if (!stillResource || markdownUriKey(stillResource) !== key) return;
    const viewColumn = vscode.window.tabGroups.activeTabGroup.viewColumn;
    const before = tabsForFile(key).length;
    await vscode.commands.executeCommand('vscode.openWith', uri, target, viewColumn);
    const opened = tabsForFile(key);
    // A replaced tab, or an open that did not happen, leaves nothing to close.
    if (opened.length <= before) return;
    const previous = findStaleTab(opened, previousType, target, viewColumn);
    if (previous) await vscode.window.tabGroups.close(previous);
}

export async function switchMarkdownEditor(uri?: vscode.Uri): Promise<void> {
    const canReplace = await hasReopenActiveCommand();
    const active = vscode.window.tabGroups.activeTabGroup.activeTab;
    const activeResource = active ? tabResource(active) : undefined;
    if (!active || !activeResource) return;
    const activeKey = markdownUriKey(activeResource);
    const requestedKey = uri ? markdownUriKey(uri) : undefined;
    if (!switchFileUri(activeKey, requestedKey)) return;

    await flushers.get(activeKey)?.();
    const stillActive = vscode.window.tabGroups.activeTabGroup.activeTab;
    const stillResource = stillActive ? tabResource(stillActive) : undefined;
    if (!stillActive || !stillResource || markdownUriKey(stillResource) !== activeKey) return;
    const current = tabEditorType(stillActive);
    const target = markdownSwitchTarget(current, nativeMarkdownEditor(vscode.env.appName));
    if (target === current) return;
    if (canReplace) {
        await vscode.commands.executeCommand('reopenActiveEditorWith', target);
        return;
    }
    await openThenClosePrevious(stillResource, current, target);
}
