import * as vscode from 'vscode';

/**
 * Document of an editable viewer. VS Code owns the modified state; the bound webview does the serialization,
 * so the save, save as and revert callbacks are installed by the handler once the webview is bound.
 * They stay undefined for viewers that never edit, which VS Code never reports as modified.
 */
export class OfficeDocument implements vscode.CustomDocument {
    save?: (cancellation: vscode.CancellationToken) => Promise<void>;
    saveAs?: (destination: vscode.Uri, cancellation: vscode.CancellationToken) => Promise<void>;
    revert?: () => Promise<void>;

    constructor(readonly uri: vscode.Uri, readonly markDirty: () => void) { }

    dispose(): void { }
}
