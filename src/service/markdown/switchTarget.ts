export const EXTENSION_MARKDOWN_EDITOR = 'cweijan.markdownViewer';
export const CURSOR_MARKDOWN_EDITOR = 'workbench.editor.markdown';

/** Cursor's own Markdown editor. Other hosts get the text editor. */
export function nativeMarkdownEditor(appName: string): string {
    return appName === 'Cursor' ? CURSOR_MARKDOWN_EDITOR : 'default';
}

/** The extension editor goes to the native one. Every other editor of this file comes back. */
export function markdownSwitchTarget(currentViewType: string | undefined, nativeEditor: string): string {
    return currentViewType === EXTENSION_MARKDOWN_EDITOR ? nativeEditor : EXTENSION_MARKDOWN_EDITOR;
}

/** The active tab is the file to switch. A request for another file is refused. */
export function switchFileUri(activeKey: string | undefined, requestedKey: string | undefined): string | undefined {
    if (!activeKey) return undefined;
    if (requestedKey !== undefined && requestedKey !== activeKey) return undefined;
    return activeKey;
}
