/** Coalesce disk-to-webview updates: bursts of external saves (e.g. an agent) cost one full re-render per interval. */
export class ExternalWebviewSyncScheduler {
    private pending: string | undefined;
    private timer: ReturnType<typeof setTimeout> | undefined;

    constructor(private readonly onFlush: (content: string) => void, private readonly intervalMs = 1000) {}

    schedule(content: string): void {
        this.pending = content;
        this.timer ??= setTimeout(() => this.flush(), this.intervalMs);
    }

    flush(): void {
        if (this.timer) {
            clearTimeout(this.timer);
            this.timer = undefined;
        }
        const content = this.pending;
        this.pending = undefined;
        if (content !== undefined) {
            this.onFlush(content);
        }
    }

    dispose(): void {
        clearTimeout(this.timer);
        this.timer = undefined;
        this.pending = undefined;
    }
}
