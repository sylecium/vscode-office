import * as vscode from 'vscode';
import { i18n } from '@/common/global';
import type { CustomAIApiFormat } from './customAIClient';
import { streamCustomAI } from './customAIClient';
import { buildPolishPrompt, type PolishPromptOptions } from './polishPrompt';

export interface AIPolishOptions extends PolishPromptOptions {
    engine?: 'vscode' | 'custom';
    vscodeModelId?: string;
    customUrl?: string;
    /** Identifiant du modèle personnalisé : la clé est lue dans SecretStorage. */
    customKeyId?: string;
    customModel?: string;
    customApiFormat?: CustomAIApiFormat;
}

/** Événements envoyés à la webview pendant une réécriture. */
interface PolishChannel {
    emit(event: 'aiPolishChunk', content: string): unknown;
    emit(event: 'aiPolishEnd'): unknown;
}

export interface VSCodeModelInfo {
    id: string;
    name: string;
    family: string;
    vendor: string;
}

const KEY_PREFIX = 'vscode-office.aiKey.';

/** Réécriture IA du Markdown par l'API de modèles de VS Code ou par un point d'accès HTTP configuré. */
export class AIPolishService {

    private abortController: AbortController | null = null;
    private cancellationSource: vscode.CancellationTokenSource | null = null;

    constructor(private readonly secrets: vscode.SecretStorage) { }

    /** Les forks de VS Code sans API de modèles n'exposent pas `lm.selectChatModels`. */
    isAvailable(): boolean {
        return typeof vscode.lm?.selectChatModels === 'function';
    }

    async listVSCodeModels(): Promise<VSCodeModelInfo[]> {
        if (!this.isAvailable()) return [];
        try {
            const models = await vscode.lm.selectChatModels();
            return (models ?? []).map(({ id, name, family, vendor }) => ({ id, name, family, vendor }));
        } catch {
            return [];
        }
    }

    storeKey(id: string, key: string): Thenable<void> {
        return key ? this.secrets.store(KEY_PREFIX + id, key) : this.secrets.delete(KEY_PREFIX + id);
    }

    removeKey(id: string): Thenable<void> {
        return this.secrets.delete(KEY_PREFIX + id);
    }

    async loadKey(id: string): Promise<string> {
        return (await this.secrets.get(KEY_PREFIX + id)) ?? '';
    }

    cancel() {
        this.cancellationSource?.cancel();
        this.abortController?.abort();
    }

    async polish(channel: PolishChannel, markdown: string, options?: AIPolishOptions) {
        this.cancel();
        this.cancellationSource = new vscode.CancellationTokenSource();
        this.abortController = new AbortController();

        if (options?.engine === 'custom') {
            await this.polishWithCustomEndpoint(channel, markdown, options);
        } else {
            await this.polishWithVSCodeModel(channel, markdown, options);
        }
    }

    private async polishWithVSCodeModel(channel: PolishChannel, markdown: string, options?: AIPolishOptions) {
        if (!this.isAvailable()) {
            vscode.window.showWarningMessage(i18n('ext.markdown.aiRequiresVscode'));
            channel.emit('aiPolishEnd');
            return;
        }
        const token = this.cancellationSource!.token;
        try {
            let model: vscode.LanguageModelChat | undefined;
            if (options?.vscodeModelId) {
                model = (await vscode.lm.selectChatModels()).find(m => m.id === options.vscodeModelId);
            }
            if (!model) {
                let models = await vscode.lm.selectChatModels({ family: 'gpt-4o' });
                if (!models?.length) {
                    models = await vscode.lm.selectChatModels();
                }
                if (!models?.length) {
                    vscode.window.showWarningMessage(i18n('ext.markdown.noAiModel'));
                    channel.emit('aiPolishEnd');
                    return;
                }
                model = models[0];
            }
            const messages = [vscode.LanguageModelChatMessage.User(buildPolishPrompt(markdown, options))];
            const response = await model.sendRequest(messages, {}, token);
            for await (const chunk of response.text) {
                if (token.isCancellationRequested) break;
                channel.emit('aiPolishChunk', chunk);
            }
            if (!token.isCancellationRequested) {
                channel.emit('aiPolishEnd');
            }
        } catch (err: any) {
            if (token.isCancellationRequested) return;
            vscode.window.showErrorMessage(i18n('ext.markdown.aiPolishFailed', String(err?.message ?? err)));
            channel.emit('aiPolishEnd');
        }
    }

    private async polishWithCustomEndpoint(channel: PolishChannel, markdown: string, options: AIPolishOptions) {
        const url = options.customUrl?.trim();
        if (!url) {
            vscode.window.showWarningMessage(i18n('ext.markdown.customAiUrlRequired'));
            channel.emit('aiPolishEnd');
            return;
        }
        try {
            await streamCustomAI({
                url,
                apiKey: options.customKeyId ? await this.loadKey(options.customKeyId) : undefined,
                model: options.customModel?.trim(),
                format: options.customApiFormat,
                prompt: buildPolishPrompt(markdown, options),
                signal: this.abortController?.signal,
                onChunk: (chunk: string) => {
                    channel.emit('aiPolishChunk', chunk);
                },
            });
            channel.emit('aiPolishEnd');
        } catch (err: any) {
            if (err?.name === 'AbortError') return;
            vscode.window.showErrorMessage(i18n('ext.markdown.customAiPolishFailed', String(err?.message ?? err)));
            channel.emit('aiPolishEnd');
        }
    }
}
