import { cloneWikilinkCopyContents } from "../util/wikilinkCopy";
import { bindImageResize } from "../pro/imageResize";
import { bindWikilinkBoundary } from "../util/wikilinkBoundary";
import { Constants } from "../constants";
import { isCtrl, isFirefox } from "../util/compatibility";
import {
    bindImageLoadingState,
    blurEvent,
    copyEvent, cutEvent, dblclickEvent,
    dropEvent,
    focusEvent,
    hotkeyEvent,
    selectEvent,
    wheelZoomFontSizeEvent,
} from "../util/editorCommonEvent";
import { paste } from "../util/fixBrowserBehavior";
import { insertPastedCode } from "../util/processCode";
import { hasClosestByClassName } from "../util/hasClosest";
import { hasClosestByHeadings } from "../util/hasClosestByHeadings";
import { isDeleteInput, recordHistoryChange } from "../util/instantHistory";
import { flushBufferedHistoryDeferred, trackHistoryInputFromEvent } from "../util/historyInputBuffer";
import {
    getEditorRange, preventImpreciseLineStartClick, setRangeByWbr,
    setSelectionFocus,
} from "../util/selection";
import { clickToc } from "../util/toc";
import {
    enterSpecialBlockEdit,
    focusCodeBlock,
    isCmCodeBlock,
    isInsideCodeBlockChrome,
    isInsideCodeMirror,
    getCodeMirrorSelectionTextForCopy,
    sanitizeCodeBlocksInCopyFragment,
    isMathBlockElement,
    isMathBlockEmpty,
    isSpecialBlock,
    isSpecialPreviewBlock,
    setupLazyCodeMirrorObserver,
} from "../codeBlock/codeMirrorManager";
import { enterInlineMathEdit } from "../math/inlineMathCodeMirror";
import { expandMarkerWithMathSync } from "./expandMarkerSync";
import { handleHtmlEditorClick } from "../htmlInline/htmlInlineEditor";
import { handleFrontMatterEditorClick } from "../codeBlock/frontMatterEditor";
import { linkClickEvent } from "../util/linkClick";
import { highlightToolbarIR } from "./highlightToolbarIR";
import { scheduleHighlightToolbar } from "../util/highlightToolbar";
import { input } from "./input";
import { processAfterRender, processHint } from "./process";
import { initBlockHandle } from "../wysiwyg/blockHandle";
import { initTableHandle } from "../wysiwyg/tableHandle";

const getHeadingMarker = (headingElement: Element) => {
    return Array.from(headingElement.children).find((item) => item.getAttribute("data-type") === "heading-marker");
};

const restoreHeadingMarker = (sourceHeading: HTMLElement | false, copiedHeading?: HTMLElement) => {
    if (!sourceHeading || !copiedHeading || sourceHeading.tagName !== copiedHeading.tagName ||
        sourceHeading.getAttribute("data-marker") !== copiedHeading.getAttribute("data-marker") ||
        copiedHeading.textContent.trim() === "" || getHeadingMarker(copiedHeading)) {
        return;
    }

    const markerElement = getHeadingMarker(sourceHeading);
    if (!markerElement) {
        return;
    }
    if (sourceHeading.firstElementChild === markerElement) {
        copiedHeading.insertBefore(markerElement.cloneNode(true), copiedHeading.firstChild);
    } else if (sourceHeading.lastElementChild === markerElement) {
        copiedHeading.appendChild(markerElement.cloneNode(true));
    }
};

class IR {
    public range: Range;
    public element: HTMLPreElement;
    public popover: HTMLDivElement;
    public processTimeoutId: number;
    public hlToolbarTimeoutId: number;
    public composingLock: boolean = false;
    public preventInput: boolean;
    private impreciseLineClickHandled = false;

    constructor(vditor: IVditor) {
        const divElement = document.createElement("div");
        divElement.className = "vditor-ir";

        divElement.innerHTML = `<pre class="vditor-reset" placeholder="${vditor.options.placeholder}"
 contenteditable="true" spellcheck="false"></pre>
<div class="vditor-panel vditor-panel--none"></div>`;

        this.element = divElement.firstElementChild as HTMLPreElement;
        this.popover = divElement.firstElementChild.nextElementSibling as HTMLDivElement;

        bindWikilinkBoundary(this.element);
        this.bindEvent(vditor);

        initBlockHandle(vditor, divElement, this.element);
        initTableHandle(vditor, divElement, this.element);

        linkClickEvent(vditor, divElement);
        focusEvent(vditor, this.element);
        dblclickEvent(vditor, this.element);
        blurEvent(vditor, this.element);
        hotkeyEvent(vditor, this.element);
        wheelZoomFontSizeEvent(vditor, this.element);
        selectEvent(vditor, this.element);
        dropEvent(vditor, this.element);
        copyEvent(vditor, this.element, this.copy);
        cutEvent(vditor, this.element, this.copy);
        bindImageLoadingState(this.element);
        bindImageResize(vditor, this.element);
        setupLazyCodeMirrorObserver(vditor);
    }

    private copy(event: ClipboardEvent, vditor: IVditor) {
        const cmSelectionText = getCodeMirrorSelectionTextForCopy(vditor);

        if (isInsideCodeMirror(event.target)) {
            if (!event.defaultPrevented && cmSelectionText) {
                event.preventDefault();
                event.stopPropagation();
                event.clipboardData.setData("text/plain", cmSelectionText);
                event.clipboardData.setData("text/html", "");
            }
            return;
        }

        const range = getSelection().getRangeAt(0);
        if (range.toString() === "") {
            if (cmSelectionText) {
                event.preventDefault();
                event.stopPropagation();
                event.clipboardData.setData("text/plain", cmSelectionText);
                event.clipboardData.setData("text/html", "");
            }
            return;
        }
        event.stopPropagation();
        event.preventDefault();

        const tempElement = document.createElement("div");
        tempElement.appendChild(cloneWikilinkCopyContents(range, vditor.ir.element));
        sanitizeCodeBlocksInCopyFragment(tempElement, vditor.ir.element, range);
        const copiedHeadings = tempElement.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6");
        restoreHeadingMarker(hasClosestByHeadings(range.startContainer), copiedHeadings.item(0));
        restoreHeadingMarker(hasClosestByHeadings(range.endContainer), copiedHeadings.item(copiedHeadings.length - 1));

        event.clipboardData.setData("text/plain", vditor.lute.VditorIRDOM2Md(tempElement.innerHTML).trim());
        event.clipboardData.setData("text/html", "");
    }

    private bindEvent(vditor: IVditor) {
        this.element.addEventListener("paste", (event: ClipboardEvent & { target: HTMLElement }) => {
            paste(vditor, event, {
                pasteCode: (code: string) => {
                    insertPastedCode(vditor, code);
                },
            });
        });

        this.element.addEventListener("compositionstart", (event: InputEvent) => {
            this.composingLock = true;
        });

        this.element.addEventListener("compositionend", (event: InputEvent) => {
            if (isInsideCodeMirror(event.target) || isInsideCodeBlockChrome(event.target)) {
                return;
            }
            if (!isFirefox()) {
                input(vditor, getSelection().getRangeAt(0).cloneRange());
            }
            this.composingLock = false;
        });

        this.element.addEventListener("input", (event: InputEvent) => {
            if (isInsideCodeMirror(event.target) || isInsideCodeBlockChrome(event.target)) {
                return;
            }
            if (event.inputType === "deleteByDrag" || event.inputType === "insertFromDrop") {
                // https://github.com/Vanessa219/vditor/issues/801 editor content drag issue
                return;
            }
            const recordInstantDelete = isDeleteInput(event);
            if (recordInstantDelete) {
                trackHistoryInputFromEvent(vditor, event);
            }
            if (this.preventInput) {
                this.preventInput = false;
                processAfterRender(vditor, {
                    enableAddUndoStack: true,
                    enableHint: true,
                    enableInput: true,
                });
                return;
            }
            if (this.composingLock || event.data === "‘" || event.data === "“" || event.data === "《") {
                return;
            }
            let shouldFlushHistory = false;
            if (!recordInstantDelete) {
                shouldFlushHistory = trackHistoryInputFromEvent(vditor, event);
            }
            input(vditor, getSelection().getRangeAt(0).cloneRange(), false, event);
            if (recordInstantDelete) {
                recordHistoryChange(vditor);
            } else if (shouldFlushHistory) {
                flushBufferedHistoryDeferred(vditor);
            }
        });

        this.element.addEventListener("mousedown", (event: MouseEvent & { target: HTMLElement }) => {
            if (isInsideCodeMirror(event.target) || isInsideCodeBlockChrome(event.target)) {
                return;
            }
            this.impreciseLineClickHandled = preventImpreciseLineStartClick(event, this.element);
        }, true);

        this.element.addEventListener("mouseup", (event: MouseEvent) => {
            if (this.impreciseLineClickHandled) {
                event.preventDefault();
                this.impreciseLineClickHandled = false;
            }
        }, true);

        this.element.addEventListener("click", (event: MouseEvent & { target: HTMLInputElement }) => {
            if (event.target.tagName === "INPUT") {
                if (event.target.checked) {
                    event.target.setAttribute("checked", "checked");
                } else {
                    event.target.removeAttribute("checked");
                }
                this.preventInput = true;
                processAfterRender(vditor);
                return;
            }

            if (handleHtmlEditorClick(vditor, event)) {
                clickToc(event, vditor);
                return;
            }

            if (handleFrontMatterEditorClick(vditor, event)) {
                clickToc(event, vditor);
                return;
            }

            const range = getEditorRange(vditor);

            const cmBlock = (event.target as HTMLElement).closest?.(
                "[data-type='code-block'], [data-type='math-block']",
            ) as HTMLElement;
            if (cmBlock && isMathBlockElement(cmBlock) && isMathBlockEmpty(cmBlock)) {
                enterSpecialBlockEdit(vditor, cmBlock);
                highlightToolbarIR(vditor);
                clickToc(event, vditor);
                return;
            }
            if (isCmCodeBlock(cmBlock)) {
                if (!isInsideCodeMirror(event.target) && !isInsideCodeBlockChrome(event.target)) {
                    highlightToolbarIR(vditor);
                    focusCodeBlock(cmBlock, vditor);
                }
                clickToc(event, vditor);
                return;
            }

            // The caret lands in the preview area after a click (special language blocks only)
            let previewElement = hasClosestByClassName(event.target, "vditor-ir__preview");
            if (!previewElement) {
                previewElement = hasClosestByClassName(
                    range.startContainer, "vditor-ir__preview");
            }
            if (previewElement) {
                const inlineMath = previewElement.closest("[data-type='math-inline']") as HTMLElement | null;
                if (inlineMath) {
                    enterInlineMathEdit(vditor, inlineMath, true);
                    highlightToolbarIR(vditor);
                    clickToc(event, vditor);
                    return;
                }
                const blockElement = previewElement.closest(
                    "[data-type='code-block'], [data-type='math-block']",
                ) as HTMLElement;
                if (isSpecialPreviewBlock(blockElement)) {
                    focusCodeBlock(blockElement, vditor);
                    highlightToolbarIR(vditor);
                    clickToc(event, vditor);
                    return;
                }
                if (!focusCodeBlock(blockElement, vditor) && previewElement.previousElementSibling
                    && !isSpecialBlock(blockElement)) {
                    if (previewElement.previousElementSibling.firstElementChild) {
                        range.selectNodeContents(previewElement.previousElementSibling.firstElementChild);
                    } else {
                        range.selectNodeContents(previewElement.previousElementSibling);
                    }
                    range.collapse(true);
                    setSelectionFocus(range);
                }
            }

            // Clicking an image puts the caret on the image address
            if (event.target.tagName === "IMG") {
                const linkElement =
                    event.target.parentElement.querySelector<HTMLSpanElement>(".vditor-ir__marker--link");
                if (linkElement) {
                    range.selectNode(linkElement);
                    setSelectionFocus(range);
                }
            }

            if (event.target === this.element && this.element.lastElementChild && range.collapsed) {
                const lastRect = this.element.lastElementChild.getBoundingClientRect();
                if (event.y > lastRect.top + lastRect.height) {
                    if (this.element.lastElementChild.tagName === "P" &&
                        this.element.lastElementChild.textContent.trim().replace(Constants.ZWSP, "") === "") {
                        range.selectNodeContents(this.element.lastElementChild);
                        range.collapse(false);
                    } else {
                        this.element.insertAdjacentHTML("beforeend",
                            `<p data-block="0">${Constants.ZWSP}<wbr></p>`);
                        setRangeByWbr(this.element, range);
                    }
                }
            }

            if (range.toString() === "") {
                expandMarkerWithMathSync(range, vditor);
            } else {
                // https://github.com/Vanessa219/vditor/pull/681 when clicking inside a selection, eventTarget and range disagree; wait for the range to change
                setTimeout(() => {
                    expandMarkerWithMathSync(getEditorRange(vditor), vditor);
                });
            }
            clickToc(event, vditor);
            highlightToolbarIR(vditor);
        });

        this.element.addEventListener("keyup", (event) => {
            if (event.isComposing || isCtrl(event)) {
                return;
            }
            if (isInsideCodeMirror(event.target) || isInsideCodeBlockChrome(event.target)) {
                return;
            }
            if (event.key === "Enter") {
            }
            scheduleHighlightToolbar(vditor);
            if ((event.key === "Backspace" || event.key === "Delete") &&
                vditor.ir.element.innerHTML !== "" && vditor.ir.element.childNodes.length === 1 &&
                vditor.ir.element.firstElementChild && vditor.ir.element.firstElementChild.tagName === "P"
                && vditor.ir.element.firstElementChild.childElementCount === 0
                && (vditor.ir.element.textContent === "" || vditor.ir.element.textContent === "\n")) {
                // Show the placeholder when empty
                vditor.ir.element.innerHTML = "";
                return;
            }
            const range = getEditorRange(vditor);
            if (event.key === "Backspace") {
                // firefox headings https://github.com/Vanessa219/vditor/issues/211
                if (isFirefox() && range.startContainer.textContent === "\n" && range.startOffset === 1) {
                    range.startContainer.textContent = "";
                    expandMarkerWithMathSync(range, vditor);
                }
                // Empty block before a formula, table before the empty block: deleting before the empty block adds an extra br to the formula
                this.element.querySelectorAll(".language-math").forEach((item) => {
                    const brElement = item.querySelector("br");
                    if (brElement) {
                        brElement.remove();
                    }
                });
            } else if (event.key.indexOf("Arrow") > -1) {
                if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                    processHint(vditor);
                }
                expandMarkerWithMathSync(range, vditor);
            } else if (event.keyCode === 229 && event.code === "" && event.key === "Unidentified") {
                // https://github.com/Vanessa219/vditor/issues/508 IR must expand the node when deleting up to it
                expandMarkerWithMathSync(range, vditor);
            }

            const previewRenderElement = hasClosestByClassName(range.startContainer, "vditor-ir__preview");

            if (previewRenderElement) {
                const blockElement = previewRenderElement.closest(
                    "[data-type='code-block'], [data-type='math-block']",
                ) as HTMLElement;
                if (blockElement && (isSpecialBlock(blockElement) || isCmCodeBlock(blockElement))) {
                    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
                        focusCodeBlock(blockElement, vditor, true);
                    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
                        focusCodeBlock(blockElement, vditor, false);
                    }
                    event.preventDefault();
                    return true;
                }
                if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
                    if (previewRenderElement.previousElementSibling.firstElementChild) {
                        range.selectNodeContents(previewRenderElement.previousElementSibling.firstElementChild);
                    } else {
                        // Inline math / html entity
                        range.selectNodeContents(previewRenderElement.previousElementSibling);
                    }
                    range.collapse(false);
                    event.preventDefault();
                    return true;
                }
                if (previewRenderElement.tagName === "SPAN" &&
                    (event.key === "ArrowDown" || event.key === "ArrowRight")) {
                    if (previewRenderElement.parentElement.getAttribute("data-type") === "html-entity") {
                        // html entity
                        previewRenderElement.parentElement.insertAdjacentText("afterend", Constants.ZWSP);
                        range.setStart(previewRenderElement.parentElement.nextSibling, 1);
                    } else {
                        range.selectNodeContents(previewRenderElement.parentElement.lastElementChild);
                    }
                    range.collapse(false);
                    event.preventDefault();
                    return true;
                }
            }
        });
    }
}

export { IR };
