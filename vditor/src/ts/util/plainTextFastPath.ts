/**
 * Fast path for non-symbol insertText: skip wbr / SpinVditorDOM / outerHTML replacement.
 * Enabled for every document size: plain characters never change the block structure,
 * so re-spinning the block on each keystroke is wasted work.
 */

export const PLAIN_TEXT_FAST_PATH_MIN_LENGTH = 0;

/** Characters (including whitespace) that trigger Markdown structure or spin processing */
const MARKDOWN_TRIGGER_RE = /[`*_~#\-+>\[\]()|!$\\=\s]/;

export const containsMarkdownTriggerChar = (text: string): boolean => {
    return MARKDOWN_TRIGGER_RE.test(text);
};

export const isPlainTextFastPathEnabled = (vditor: IVditor): boolean => {
    return (vditor.documentInitialLength ?? 0) >= PLAIN_TEXT_FAST_PATH_MIN_LENGTH;
};

export const canUsePlainTextFastPath = (vditor: IVditor, event: InputEvent): boolean => {
    if (!isPlainTextFastPathEnabled(vditor)) {
        return false;
    }
    if (event.isComposing) {
        return false;
    }
    if (event.inputType !== "insertText") {
        return false;
    }
    if (!event.data) {
        return false;
    }
    return !containsMarkdownTriggerChar(event.data);
};
