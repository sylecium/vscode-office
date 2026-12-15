import * as vscode from 'vscode';
import { extensionResource, getExtensionUri, readExtensionText } from './extensionResource';
import { IconService } from '../service/icon/iconService';

interface ViewOption {
    route: string;
    fileName?: string;
    // Serialised as-is; typed by the git history product so the common layer does not depend on it.
    gitHistoryInit?: object;
    gitHistorySettings?: { quickSyncButton: boolean };
}

// Only these views draw file icons; the icon maps weigh about 418 KB in every page that embeds them.
const ROUTES_WITH_ICONS = new Set(['zip', 'gitHistory']);

export class ReactApp {

    private static context: vscode.ExtensionContext;
    private static webviewUri: vscode.Uri;
    public static IS_DEV = false;

    public static init(context: vscode.ExtensionContext) {
        this.context = context;
        this.webviewUri = extensionResource(context, 'out', 'webview');
        this.IS_DEV = context.extensionMode == vscode.ExtensionMode.Development;
    }

    public static async view(webview: vscode.Webview, option: ViewOption) {
        const html = await this.readContent();
        const iconConfig = ROUTES_WITH_ICONS.has(option.route)
            ? await IconService.getInstance().getWebviewConfig(this.context, webview)
            : undefined;
        webview.html = this.buildPath(this.withCsp(html, webview, option.route), webview)
            .replace(`{{configs}}`, JSON.stringify({
                ...option,
                ...iconConfig,
                language: vscode.env.language,
                config: vscode.workspace.getConfiguration('vscode-office')
            }));
    }

    private static async readContent(): Promise<string> {
        if (this.IS_DEV) {
            const devServerUrl = 'http://127.0.0.1:5739';
            const data = await (await fetch(`${devServerUrl}/index.html`)).text();
            return data.replace(/(["'])\/(?=(?:@|src\/|index\.html\?))/g, `$1${devServerUrl}/`);
        }
        return readExtensionText(this.context, 'out', 'webview', 'index.html');
    }

    // The dev server needs inline scripts and a websocket for HMR, so the policy only applies to the built webview.
    private static withCsp(html: string, webview: vscode.Webview, route: string): string {
        if (this.IS_DEV) return html;
        const { cspSource } = webview;
        // heic2any (image viewer) builds functions at runtime; the woff2 decoder (font viewer) instantiates WebAssembly.
        const scriptEval = route === 'image' ? ` 'unsafe-eval'` : route === 'font' ? ` 'wasm-unsafe-eval'` : '';
        const csp = [
            `default-src 'none'`,
            `script-src ${cspSource}${scriptEval}`,
            `style-src ${cspSource} blob: 'unsafe-inline'`,
            `img-src ${cspSource} data: blob: https:`,
            `font-src ${cspSource} data: blob:`,
            `connect-src ${cspSource} blob: data:`,
            `worker-src blob: ${cspSource}`,
            `object-src 'none'`,
            // <base href> points at the extension's webview URI, so 'none' would break every relative asset.
            `base-uri ${cspSource}`,
        ].join('; ');
        return html.replace('<meta charset="UTF-8" />', `$&\n  <meta http-equiv="Content-Security-Policy" content="${csp}">`);
    }

    private static buildPath(data: string, webview: vscode.Webview): string {
        const baseUrl = ReactApp.getBaseUrl(webview);
        return data.replace('<base href="/">', `<base href="${baseUrl}/">`);
    }

    private static getBaseUrl(webview: vscode.Webview) {
        if (this.IS_DEV) {
            return `http://127.0.0.1:5739`;
        }
        return webview.asWebviewUri(this.webviewUri).toString();
    }

    public static getExtensionUri(): vscode.Uri {
        return getExtensionUri(this.context);
    }

}