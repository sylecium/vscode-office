import {buildEditorHtmlForMarkdown, restoreVoidHtmlInlineTokens} from "../codeBlock/codeMirrorManager";
import {code160to32} from "../util/code160to32";
import {formatMs, logPerf} from "../util/log";

export const getMarkdown = (vditor: IVditor) => {
    const debug = vditor.options.debugger;
    const totalStart = debug ? performance.now() : 0;

    let stepStart = debug ? performance.now() : 0;
    const voidHtmlSources: string[] = [];
    const html = buildEditorHtmlForMarkdown(vditor, voidHtmlSources);
    const buildHtmlMs = debug ? performance.now() - stepStart : 0;

    stepStart = debug ? performance.now() : 0;
    let markdown = "";
    if (vditor.currentMode === "wysiwyg") {
        markdown = code160to32(vditor.lute.VditorDOM2Md(html));
    } else if (vditor.currentMode === "ir") {
        markdown = code160to32(vditor.lute.VditorIRDOM2Md(html));
    }
    markdown = restoreVoidHtmlInlineTokens(markdown, voidHtmlSources);
    const toMarkdownMs = debug ? performance.now() - stepStart : 0;

    logPerf(debug, "[vditor markdown] getMarkdown", {
        buildHtmlMs: formatMs(buildHtmlMs),
        toMarkdownMs: formatMs(toMarkdownMs),
        totalMs: formatMs(debug ? performance.now() - totalStart : 0),
    });

    return markdown;
};
