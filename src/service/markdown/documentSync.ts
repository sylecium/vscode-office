const normalizeMarkdown = (content: string) => content.replace(/\r/g, '');

/**
 * True when the file changed under an unsaved edit, so the edit must not replace it.
 * The baseline is the last content known to be on disk, not the last edit applied to the open document.
 */
export function diskConflictsWithEdit(disk: string | undefined, baseline: string | undefined, next: string): boolean {
    if (disk === undefined || baseline === undefined) return false;
    const onDisk = normalizeMarkdown(disk);
    return onDisk !== normalizeMarkdown(baseline) && onDisk !== normalizeMarkdown(next);
}

/** Serialize writebacks and identify their change notifications while they are in flight. */
export class MarkdownDocumentSync {
    private queue: Promise<unknown> = Promise.resolve();
    private writingContent: string | undefined;
    private pendingWrites = 0;

    constructor(private readonly write: (content: string) => PromiseLike<boolean>) {}

    isWriteback(content: string): boolean {
        return this.writingContent !== undefined && this.writingContent === normalizeMarkdown(content);
    }

    /** True from the moment a write is queued until it finishes, including the gap before it starts. */
    isWriting(): boolean {
        return this.pendingWrites > 0;
    }

    update(content: string): Promise<boolean> {
        const normalized = normalizeMarkdown(content);
        this.pendingWrites += 1;
        const operation = this.queue.then(async () => {
            this.writingContent = normalized;
            try {
                return await this.write(normalized);
            } finally {
                this.writingContent = undefined;
                this.pendingWrites -= 1;
            }
        });
        // A failed write must not prevent subsequent edits from being synchronized.
        this.queue = operation.catch(() => undefined);
        return operation;
    }
}
