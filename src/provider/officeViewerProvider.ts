import { ReactApp } from '@/common/reactApp';
import { getFileSuffix } from '@/common/fileSuffix';
import * as vscode from 'vscode';
import { Handler } from '../common/handler';
import { Util } from '../common/util';
import { handleImage, isImage } from './handlers/imageHandler';
import { handleSvg } from './handlers/svgHandler';
import { isVirtualUri, readUriText } from './handlers/officeContent';
import { forgetOwnSave, handleCommonEvent } from './compress/commonHandler';
import { OfficeDocument } from './officeDocument';
import { unsavedViewers } from '@/common/reopenEditor';
import { printDocxToPdf } from '@/service/docxPrint';
import { extensionResource, getExtensionResourceRoots, readExtensionText } from '@/common/extensionResource';

/**
 * support view office files
 */
export class OfficeViewerProvider implements vscode.CustomEditorProvider<OfficeDocument> {

	private readonly changeEmitter = new vscode.EventEmitter<vscode.CustomDocumentContentChangeEvent<OfficeDocument>>();
	readonly onDidChangeCustomDocument = this.changeEmitter.event;

	constructor(private context: vscode.ExtensionContext) { }

	bindCustomEditors(viewOption: { webviewOptions: vscode.WebviewPanelOptions }, imageViewOption = viewOption) {
		// VS Code routes a change event to every registration of a provider, so each view type gets its own instance.
		const bind = (viewType: string, option: { webviewOptions: vscode.WebviewPanelOptions }) =>
			vscode.window.registerCustomEditorProvider(viewType, new OfficeViewerProvider(this.context), { ...option, supportsMultipleEditorsPerDocument: false });
		return [
			bind('cweijan.officeViewer', viewOption),
			bind('cweijan.htmlViewer', viewOption),
			bind('cweijan.imageViewer', imageViewOption),
			bind('cweijan.parquetViewer', viewOption),
		];
	}

	public openCustomDocument(uri: vscode.Uri, openContext: vscode.CustomDocumentOpenContext, token: vscode.CancellationToken): OfficeDocument {
		const document: OfficeDocument = new OfficeDocument(uri, () => this.changeEmitter.fire({ document }));
		return document;
	}

	public async saveCustomDocument(document: OfficeDocument, cancellation: vscode.CancellationToken): Promise<void> {
		await document.save?.(cancellation);
	}

	public async saveCustomDocumentAs(document: OfficeDocument, destination: vscode.Uri, cancellation: vscode.CancellationToken): Promise<void> {
		await document.saveAs?.(destination, cancellation);
	}

	public async revertCustomDocument(document: OfficeDocument, cancellation: vscode.CancellationToken): Promise<void> {
		unsavedViewers.delete(document.uri.toString());
		await document.revert?.();
	}

	/**
	 * Backups would need the webview to serialize on every pause of the user, and nothing restores them on reopening.
	 * A silent empty backup would make VS Code close the window without asking, so this fails instead: a failed
	 * scheduled backup is only logged, and a failed backup at shutdown makes VS Code report the error and offer
	 * the usual save prompt (checked in the workbench sources of VS Code 1.150, vscode.d.ts does not specify it).
	 */
	public backupCustomDocument(document: OfficeDocument, context: vscode.CustomDocumentBackupContext, cancellation: vscode.CancellationToken): Thenable<vscode.CustomDocumentBackup> {
		return Promise.reject(new Error('Unsaved changes of this viewer cannot be backed up: save the file before closing the window.'));
	}

	public resolveCustomEditor(document: OfficeDocument, webviewPanel: vscode.WebviewPanel, token: vscode.CancellationToken): void | Thenable<void> {
		const uri = document.uri;
		const webview = webviewPanel.webview;
		const folderPath = vscode.Uri.joinPath(uri, '..');
		webview.options = {
			enableScripts: true,
			localResourceRoots: [...getExtensionResourceRoots(this.context), folderPath],
		};

		const suffix = getFileSuffix(uri.fsPath);
		// The file is the whole webview document, so it must not receive the save channel.
		if (suffix === '.htm' || suffix === '.html' || suffix === '.xhtml') {
			if (isVirtualUri(uri)) {
				void this.loadVirtualHtml(webviewPanel, uri, folderPath);
			} else {
				void this.loadWorkspaceHtml(webviewPanel, uri, folderPath);
			}
			return;
		}

		const handler = Handler.bind(webviewPanel, uri);

		let route: string;
		const isSvg = /\.svg$/i.test(suffix);
		// L'image recharge sa liste de fichiers à la place du rechargement commun.
		handleCommonEvent(uri, handler, { skipOpen: isSvg, skipReload: isImage(suffix), document });
		if (isSvg) {
			route = 'svg';
			const reloadSvg = handleSvg(handler, uri);
			document.revert = async () => {
				forgetOwnSave(uri);
				await reloadSvg();
			};
		} else if (isImage(suffix)) {
			handleImage(handler, uri, webview);
			route = 'image';
		}
		switch (suffix) {
			case '.xlsx':
			case '.xlsm':
			case '.xls':
			case '.csv':
			case '.tsv':
			case '.ods':
				route = 'excel';
				break;
			case '.docx':
			case '.dotx':
				route = 'word';
				handler.on('print', (html: string) => printDocxToPdf(this.context, uri, html));
				break;
			case '.pptx':
			case '.pptm':
				route = 'ppt';
				break;
			case '.ttf':
			case '.woff':
			case '.woff2':
			case '.otf':
				route = 'font';
				break;
			case '.pdf':
				void this.loadPdfViewer(webview);
				break;
			case '.epub':
				route = 'epub';
				break;
			case '.icns':
				route = 'icns';
				break;
			case '.psd':
				route = 'psd';
				break;
			case '.xmind':
				route = 'xmind';
				break;
			case '.parquet':
				route = 'parquet';
				break;
			default:
				if (route) break;
				vscode.commands.executeCommand('vscode.openWith', uri, 'default');
		}
		if (route) return ReactApp.view(webview, { route });
	}

	/** The official pdf.js viewer page, given the webview source in its CSP and our script and stylesheet next to the viewer's own. */
	private async loadPdfViewer(webview: vscode.Webview) {
		const html = await readExtensionText(this.context, 'resource', 'pdf', 'web', 'viewer.html');
		const root = this.getBaseUrl(webview, 'pdf');
		const lib = this.getBaseUrl(webview, 'lib');
		webview.html = html
			.replaceAll("'self'", webview.cspSource)
			.replace('<head>', `<head><base href="${root}/web/"><link rel="stylesheet" href="${root}/extension.css"><script src="${lib}/vscode.js"></script><script src="${root}/extension.js"></script>`);
	}

	private async loadWorkspaceHtml(webviewPanel: vscode.WebviewPanel, uri: vscode.Uri, folderPath: vscode.Uri) {
		const webview = webviewPanel.webview;
		const render = async () => {
			const content = await readUriText(uri);
			webview.html = Util.buildPath(content, webview, folderPath);
		};
		await render();
		Util.listen(webviewPanel, uri, () => {
			void render();
		});
	}

	private async loadVirtualHtml(webviewPanel: vscode.WebviewPanel, uri: vscode.Uri, folderPath: vscode.Uri) {
		try {
			const content = await readUriText(uri);
			webviewPanel.webview.html = Util.buildPath(content, webviewPanel.webview, folderPath);
		} catch (error) {
			const message = error instanceof Error ? error.message : 'Failed to read HTML';
			webviewPanel.webview.html = `<pre>${message}</pre>`;
		}
	}

	private getBaseUrl(webview: vscode.Webview, path: string) {
		const baseUrl = webview.asWebviewUri(extensionResource(this.context, 'resource', path))
			.toString().replace(/\?.+$/, '').replace('https://git', 'https://file');
		return baseUrl;
	}

}
