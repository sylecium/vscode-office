import {Constants} from "../constants";
import {getMarkdown} from "../markdown/getMarkdown";
import {fireContentInput} from "../util/saveToolbarState";
import {removeCurrentToolbar} from "../toolbar/setToolbar";
import {accessLocalStorage} from "../util/compatibility";
import {saveCacheFocus} from "../util/cacheFocus";
import {clearHistoryInputBuffer, getHistoryBurstStart, setHistoryPending} from "../util/historyInputBufferState";
import {listToggle} from "../util/fixBrowserBehavior";
import {hasClosestBlock, hasClosestByAttribute, hasClosestByClassName, hasClosestByMatchTag} from "../util/hasClosest";
import {getEditorRange, setRangeByWbr, setSelectionFocus} from "../util/selection";
import {
    cancelIdleHistory,
    getHistoryMaxWaitFactor,
    getHistoryRecordWait,
    scheduleIdleHistory,
} from "../util/historySchedule";
import {scheduleRenderToc} from "../util/toc";
import {highlightToolbarIR} from "./highlightToolbarIR";
import {input} from "./input";
import {setListHeading} from "../util/listHeading";

export const processHint = (vditor: IVditor) => {
    vditor.hint.render(vditor);
};

export const recordHistory = (vditor: IVditor, options = {
    enableAddUndoStack: true,
    enableHint: false,
    enableInput: true,
}) => {
    if (vditor.ir.composingLock) {
        return;
    }
    cancelIdleHistory(vditor.ir);
    setHistoryPending(vditor);
    // Full-document serialization: skipped when nothing reads it, e.g. when a document opens.
    const needsText = options.enableInput || vditor.options.counter.enable || vditor.options.cache.enable;
    const text = needsText ? getMarkdown(vditor) : "";
    if (options.enableInput) {
        fireContentInput(vditor, text);
    }

    if (vditor.options.counter.enable) {
        vditor.counter.render(vditor, text);
    }

    if (vditor.options.cache.enable && accessLocalStorage()) {
        localStorage.setItem(vditor.options.cache.id, text);
        saveCacheFocus(vditor);
        if (vditor.options.cache.after) {
            vditor.options.cache.after(text);
        }
    }

    if (options.enableAddUndoStack) {
        vditor.undo.addToUndoStack(vditor);
    }

    if (vditor.options.outline.enable) {
        scheduleRenderToc(vditor);
    }

    clearHistoryInputBuffer(vditor);
};

export const processAfterRender = (vditor: IVditor, options = {
    enableAddUndoStack: true,
    enableHint: false,
    enableInput: true,
}) => {
    if (options.enableHint) {
        processHint(vditor);
    }

    clearTimeout(vditor.ir.processTimeoutId);
    cancelIdleHistory(vditor.ir);
    setHistoryPending(vditor, options);
    const wait = getHistoryRecordWait(
        getHistoryBurstStart(vditor),
        vditor.options.undoDelay,
        getHistoryMaxWaitFactor(vditor),
        options.enableAddUndoStack,
    );
    vditor.ir.processTimeoutId = window.setTimeout(() => {
        scheduleIdleHistory(vditor.ir, () => recordHistory(vditor, options));
    }, wait);
};

export const processHeading = (vditor: IVditor, value: string) => {
    const range = getEditorRange(vditor);
    if (setListHeading(vditor, range, value)) {
        input(vditor, range.cloneRange());
        highlightToolbarIR(vditor);
        return;
    }
    const headingElement = hasClosestBlock(range.startContainer) || range.startContainer as HTMLElement;
    if (headingElement) {
        const headingMarkerElement = headingElement.querySelector(".vditor-ir__marker--heading");
        if (headingMarkerElement) {
            headingMarkerElement.innerHTML = value;
        } else {
            headingElement.insertAdjacentText("afterbegin", value);
            range.selectNodeContents(headingElement);
            range.collapse(false);
        }
        input(vditor, range.cloneRange());
        highlightToolbarIR(vditor);
    }
};

// Offsets ignore the zero-width spaces that rendering inserts, so they stay valid across a re-render
const stripZwsp = (text: string) => text.split(Constants.ZWSP).join("");

const getTextOffset = (blockElement: HTMLElement, container: Node, offset: number) => {
    const preRange = document.createRange();
    preRange.selectNodeContents(blockElement);
    preRange.setEnd(container, offset);
    return stripZwsp(preRange.toString()).length;
};

const selectTextOffsets = (blockElement: HTMLElement, start: number, end: number) => {
    const range = document.createRange();
    const walker = document.createTreeWalker(blockElement, NodeFilter.SHOW_TEXT);
    const nodeOffset = (text: string, count: number) => {
        let offset = 0;
        while (count > 0 && offset < text.length) {
            if (text[offset++] !== Constants.ZWSP) {
                count--;
            }
        }
        return offset;
    };
    let startFound = false;
    let index = 0;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const next = index + stripZwsp(node.textContent).length;
        if (!startFound && start < next) {
            range.setStart(node, nodeOffset(node.textContent, start - index));
            startFound = true;
        }
        if (startFound && end <= next) {
            range.setEnd(node, nodeOffset(node.textContent, end - index));
            setSelectionFocus(range);
            return;
        }
        index = next;
    }
};

const removeInline = (range: Range, vditor: IVditor, type: string) => {
    const inlineElement = hasClosestByAttribute(range.startContainer, "data-type", type) as HTMLElement;
    if (inlineElement) {
        const keepSelection = !range.collapsed;
        inlineElement.firstElementChild.remove();
        inlineElement.lastElementChild.remove();
        if (keepSelection) {
            const endRange = range.cloneRange();
            endRange.collapse(false);
            endRange.insertNode(document.createElement("wbr"));
        }
        range.insertNode(document.createElement("wbr"));
        const tempElement = document.createElement("div");
        tempElement.innerHTML = vditor.lute.SpinVditorIRDOM(inlineElement.outerHTML);
        inlineElement.outerHTML = tempElement.firstElementChild.innerHTML.trim();
        if (keepSelection) {
            // setRangeByWbr consumes the end marker, the start marker is left
            setRangeByWbr(vditor.ir.element, range);
            const startWbrElement = vditor.ir.element.querySelector("wbr");
            range.setStartBefore(startWbrElement);
            startWbrElement.remove();
            setSelectionFocus(range);
        }
    }
};

export const processToolbar = (vditor: IVditor, actionBtn: Element, prefix: string, suffix: string) => {
    const range = getEditorRange(vditor);
    const commandName = actionBtn.getAttribute("data-type");
    let typeElement = range.startContainer as HTMLElement;
    if (typeElement.nodeType === 3) {
        typeElement = typeElement.parentElement;
    }
    let useHighlight = true;
    // Remove
    if (actionBtn.classList.contains("vditor-menu--current")) {
        if (commandName === "quote") {
            const quoteElement = hasClosestByMatchTag(typeElement, "BLOCKQUOTE");
            if (quoteElement) {
                range.insertNode(document.createElement("wbr"));
                quoteElement.outerHTML = quoteElement.innerHTML.trim() === "" ?
                    `<p data-block="0">${quoteElement.innerHTML}</p>` : quoteElement.innerHTML;
            }
        } else if (commandName === "link") {
            const aElement = hasClosestByAttribute(range.startContainer, "data-type", "a") as HTMLElement;
            if (aElement) {
                const aTextElement = hasClosestByClassName(range.startContainer, "vditor-ir__link");
                if (aTextElement) {
                    range.insertNode(document.createElement("wbr"));
                    aElement.outerHTML = aTextElement.innerHTML;
                } else {
                    aElement.outerHTML = aElement.querySelector(".vditor-ir__link").innerHTML + "<wbr>";
                }
            }
        } else if (commandName === "italic") {
            removeInline(range, vditor, "em");
        } else if (commandName === "bold") {
            removeInline(range, vditor, "strong");
        } else if (commandName === "strike") {
            removeInline(range, vditor, "s");
        } else if (commandName === "inline-code") {
            removeInline(range, vditor, "code");
        } else if (commandName === "check" || commandName === "list" || commandName === "ordered-list") {
            listToggle(vditor, range, commandName);
            useHighlight = false;
            actionBtn.classList.remove("vditor-menu--current");
        }
    } else {
        // Add
        if (vditor.ir.element.childNodes.length === 0) {
            vditor.ir.element.innerHTML = '<p data-block="0"><wbr></p>';
            setRangeByWbr(vditor.ir.element, range);
        }
        const blockElement = hasClosestBlock(range.startContainer);
        if (commandName === "line") {
            if (blockElement) {
                const hrHTML = '<hr data-block="0"><p data-block="0"><wbr>\n</p>';
                if (blockElement.innerHTML.trim() === "") {
                    blockElement.outerHTML = hrHTML;
                } else {
                    blockElement.insertAdjacentHTML("afterend", hrHTML);
                }
            }
        } else if (commandName === "quote") {
            if (blockElement) {
                range.insertNode(document.createElement("wbr"));
                blockElement.outerHTML = `<blockquote data-block="0">${blockElement.outerHTML}</blockquote>`;
                useHighlight = false;
                actionBtn.classList.add("vditor-menu--current");
            }
        } else if (commandName === "link") {
            let html;
            if (range.toString() === "") {
                html = `${prefix}<wbr>${suffix}`;
            } else {
                html = `${prefix}${range.toString()}${suffix.replace(")", "<wbr>)")}`;
            }
            document.execCommand("insertHTML", false, html);
            useHighlight = false;
            actionBtn.classList.add("vditor-menu--current");
        } else if (commandName === "italic" || commandName === "bold" || commandName === "strike"
            || commandName === "inline-code" || commandName === "code" || commandName === "table") {
            let html;
            let keptSelection: { start: number, end: number } | undefined;
            if (range.toString() === "") {
                html = `${prefix}<wbr>${suffix}`;
            } else {
                if (commandName === "code" || commandName === "table") {
                    html = `${prefix}${range.toString()}<wbr>${suffix}`;
                } else {
                    html = `${prefix}${range.toString()}${suffix}<wbr>`;
                    // Keep the text selected so that bold, italic... can be chained
                    if (blockElement && blockElement.contains(range.endContainer)) {
                        const start = getTextOffset(blockElement, range.startContainer, range.startOffset)
                            + prefix.length;
                        keptSelection = {end: start + range.toString().length, start};
                    }
                }
                range.deleteContents();
            }
            if (commandName === "table" || commandName === "code") {
                html = "\n" + html + "\n\n";
            }

            const spanElement = document.createElement("span");
            spanElement.innerHTML = html;
            range.insertNode(spanElement);
            input(vditor, range);
            if (keptSelection) {
                const renderedBlockElement = hasClosestBlock(getEditorRange(vditor).startContainer);
                if (renderedBlockElement) {
                    selectTextOffsets(renderedBlockElement, keptSelection.start, keptSelection.end);
                }
            }

            if (commandName === "table") {
                range.selectNodeContents(getSelection().getRangeAt(0).startContainer.parentElement);
                setSelectionFocus(range);
            }
        } else if (commandName === "check" || commandName === "list" || commandName === "ordered-list") {
            listToggle(vditor, range, commandName, false);
            useHighlight = false;
            removeCurrentToolbar(vditor.toolbar.elements, ["check", "list", "ordered-list"]);
            actionBtn.classList.add("vditor-menu--current");
        }
    }
    setRangeByWbr(vditor.ir.element, range);
    processAfterRender(vditor);
    if (useHighlight) {
        highlightToolbarIR(vditor);
    }
};
