import * as vscode from 'vscode';

export const EXTENSION_HOST_WEB_CONTEXT = 'office.extensionHost.web';

let webExtensionHost = false;

export function setExtensionHostContext(): void {
    webExtensionHost = true;
    void vscode.commands.executeCommand('setContext', EXTENSION_HOST_WEB_CONTEXT, true);
}

/** Hôte d'extension sans Node.js : seul le paquet `extension.web.js` l'active, les modules `fs` et `child_process` sont des shims. */
export function isWebExtensionHost(): boolean {
    return webExtensionHost;
}

/** Interface dans un navigateur, quel que soit l'hôte d'extension (Node.js sur un serveur distant, ou web). */
export function isWebUI(): boolean {
    return vscode.env.uiKind === vscode.UIKind.Web;
}
