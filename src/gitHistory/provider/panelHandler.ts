import { SimpleEventEmitter } from '../../common/simpleEventEmitter';
import type { EmitArgs } from '../../common/messageTypes';
import type { GitHistoryExtensionEvents, GitHistoryWebviewEvents } from '../types/messages';
import { WebviewPanel } from 'vscode';

export class PanelHandler {
    constructor(
        public readonly panel: WebviewPanel,
        private readonly eventEmitter: SimpleEventEmitter
    ) { }

    on<K extends keyof GitHistoryExtensionEvents & string>(
        event: K,
        callback: (content: GitHistoryExtensionEvents[K]) => void | Promise<void>,
    ): this {
        this.eventEmitter.on(event, async (content: unknown) => {
            await callback(content as GitHistoryExtensionEvents[K]);
        });
        return this;
    }

    emit<K extends keyof GitHistoryWebviewEvents & string>(
        event: K,
        ...[content]: EmitArgs<GitHistoryWebviewEvents, K>
    ): this {
        this.panel.webview.postMessage({ type: event, content });
        return this;
    }

    static bind(panel: WebviewPanel): PanelHandler {
        const eventEmitter = new SimpleEventEmitter();
        panel.onDidDispose(() => eventEmitter.emit('dispose'));
        panel.webview.onDidReceiveMessage((message: { type: string; content?: unknown }) => {
            eventEmitter.emit(message.type, message.content);
        });
        return new PanelHandler(panel, eventEmitter);
    }
}
