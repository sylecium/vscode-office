import {Constants} from "../constants";
import {isHeadingMD, isHrMD} from "../util/fixBrowserBehavior";
import {
    getTopList,
    hasClosestBlock, hasClosestByAttribute,
    hasClosestByClassName,
} from "../util/hasClosest";
import {hasClosestByTag} from "../util/hasClosestByHeadings";
import {log} from "../util/log";
import {processCodeRender} from "../util/processCode";
import {
    deactivateCodeMirrorsInScope,
    autoFocusCreatedBlockAfterSpin,
    focusCmBlockAtCursor,
    focusEmptyMathBlockAfterSpin,
    isCmCodeBlock,
    renderCodeBlocksInScope,
} from "../codeBlock/codeMirrorManager";
import {getEditorRange, getSelectPosition, preserveEditorScroll, setRangeByWbr} from "../util/selection";
import {expandMarker} from "./expandMarker";
import {scheduleRenderToc} from "../util/toc";
import {processAfterRender} from "./process";

export const input = (vditor: IVditor, range: Range, ignoreSpace = false, event?: InputEvent) => {
    let blockElement = hasClosestBlock(range.startContainer);
    // Spaces may be typed before and after
    if (blockElement && !ignoreSpace && blockElement.getAttribute("data-type") !== "code-block") {
        if ((isHrMD(blockElement.innerHTML) && blockElement.previousElementSibling) ||
            isHeadingMD(blockElement.innerHTML)) {
            return;
        }

        // Handle leading and trailing spaces
        const startOffset = getSelectPosition(blockElement, vditor.ir.element, range).start;

        // Read textContent once: re-reading it per iteration is O(n^2) on large blocks.
        const blockText = blockElement.textContent;

        // Spaces may be typed at the start
        let startSpace = true;
        // Space after a soft line break
        const lineStart = blockText.lastIndexOf("\n", startOffset - 1);
        for (let i = startOffset - 1; i > lineStart; i--) {
            const ch = blockText.charAt(i);
            // Deleting before several tabs does not create a code block https://github.com/Vanessa219/vditor/issues/162 1
            if (ch !== " " && ch !== "\t") {
                startSpace = false;
                break;
            }
        }
        if (startOffset === 0) {
            startSpace = false;
        }

        // Spaces may be typed at the end
        let endSpace = true;
        for (let i = startOffset - 1; i < blockText.length; i++) {
            const ch = blockText.charAt(i);
            if (ch !== " " && ch !== "\n") {
                endSpace = false;
                break;
            }
        }

        // Defer serialization to the debounced snapshot instead of a full getMarkdown per keystroke.
        if (startSpace) {
            processAfterRender(vditor);
            return;
        }
        if (endSpace) {
            const markerElement = hasClosestByClassName(range.startContainer, "vditor-ir__marker");
            if (markerElement) {
                // inline marker space https://github.com/Vanessa219/vditor/issues/239
            } else {
                const previousNode = range.startContainer.previousSibling as HTMLElement;
                if (previousNode && previousNode.nodeType !== 3 && previousNode.classList.contains("vditor-ir__node--expand")) {
                    // FireFox https://github.com/Vanessa219/vditor/issues/239
                    previousNode.classList.remove("vditor-ir__node--expand");
                }
                processAfterRender(vditor);
                return;
            }
        }
    }

    vditor.ir.element.querySelectorAll(".vditor-ir__node--expand").forEach((item) => {
        item.classList.remove("vditor-ir__node--expand");
    });

    if (!blockElement) {
        // Using a top-level block element, so use innerHTML
        blockElement = vditor.ir.element;
    }

    // Save the caret: remove leftover wbr so setRangeByWbr does not hit a stale marker at the document start
    vditor.ir.element.querySelectorAll("wbr").forEach((wbr) => {
        wbr.remove();
    });
    const previewRenderElement = hasClosestByClassName(range.startContainer, "vditor-ir__preview");
    if (previewRenderElement) {
        previewRenderElement.previousElementSibling.insertAdjacentHTML("beforeend", "<wbr>");
    } else {
        range.insertNode(document.createElement("wbr"));
    }

    // Remove the browser's default styles
    blockElement.querySelectorAll("[style]").forEach((item) => {
        item.removeAttribute("style");
    });

    if (blockElement.getAttribute("data-type") === "link-ref-defs-block") {
        // Update link references
        blockElement = vditor.ir.element;
    }

    const isIRElement = blockElement === vditor.ir.element;
    const footnoteElement = hasClosestByAttribute(blockElement, "data-type", "footnotes-block");
    let html = "";
    if (!isIRElement) {
        const blockquoteElement = hasClosestByTag(range.startContainer, "BLOCKQUOTE");
        // Lists need the topmost level
        const topListElement = getTopList(range.startContainer);
        if (topListElement) {
            blockElement = topListElement;
        }

        // Go up to the quote level, otherwise > --- parses as front-matter; parse blockquote if a list contains one; parse the list if a blockquote contains one
        if (blockquoteElement && (!topListElement || (topListElement && !blockquoteElement.contains(topListElement)))) {
            blockElement = blockquoteElement;
        }

        // Update footnotes
        if (footnoteElement) {
            blockElement = footnoteElement;
        }

        html = blockElement.outerHTML;

        if (blockElement.tagName === "UL" || blockElement.tagName === "OL") {
            // For lists, the lists above and below must be redrawn too
            const listPrevElement = blockElement.previousElementSibling;
            const listNextElement = blockElement.nextElementSibling;
            if (listPrevElement && (listPrevElement.tagName === "UL" || listPrevElement.tagName === "OL")) {
                html = listPrevElement.outerHTML + html;
                listPrevElement.remove();
            }
            if (listNextElement && (listNextElement.tagName === "UL" || listNextElement.tagName === "OL")) {
                html = html + listNextElement.outerHTML;
                listNextElement.remove();
            }
            // Firefox: Enter in a list does not create a new list item https://github.com/Vanessa219/vditor/issues/194
            html = html.replace("<div><wbr><br></div>", "<li><p><wbr><br></p></li>");
        } else if (blockElement.previousElementSibling &&
            blockElement.previousElementSibling.textContent.replace(Constants.ZWSP, "") !== "" &&
            event && event.inputType === "insertParagraph") {
            // A line break requires processing the previous paragraph
            html = blockElement.previousElementSibling.outerHTML + html;
            blockElement.previousElementSibling.remove();
        }
        if (!blockElement.textContent.startsWith("```")) {
            // Add link references
            vditor.ir.element.querySelectorAll("[data-type='link-ref-defs-block']").forEach((item) => {
                if (item && blockElement !== item) {
                    html += item.outerHTML;
                    item.remove();
                }
            });

            // Add footnotes
            vditor.ir.element.querySelectorAll("[data-type='footnotes-block']").forEach((item) => {
                if (item && blockElement !== item) {
                    html += item.outerHTML;
                    item.remove();
                }
            });
        }
    } else {
        html = blockElement.innerHTML;
    }

    log("SpinVditorIRDOM", html, "argument", vditor.options.debugger);
    const spinBeforeHtml = html;
    const spinScope = isIRElement ? vditor.ir.element : blockElement;
    deactivateCodeMirrorsInScope(vditor, spinScope);
    html = vditor.lute.SpinVditorIRDOM(html);
    log("SpinVditorIRDOM", html, "result", vditor.options.debugger);

    preserveEditorScroll(vditor, () => {
        if (isIRElement) {
            blockElement.innerHTML = html;
        } else {
            blockElement.outerHTML = html;

            // Update the tips in the body
            if (footnoteElement) {
                const footnoteItemElement = hasClosestByAttribute(vditor.ir.element.querySelector("wbr"),
                    "data-type", "footnotes-def");
                if (footnoteItemElement) {
                    const footnoteItemText = footnoteItemElement.textContent;
                    const marker = footnoteItemText.substring(1, footnoteItemText.indexOf("]:"));
                    const footnoteRefElement = vditor.ir.element.querySelector(`sup[data-type="footnotes-ref"][data-footnotes-label="${marker}"]`);
                    if (footnoteRefElement) {
                        footnoteRefElement.setAttribute("aria-label",
                            footnoteItemText.substr(marker.length + 3).trim().substr(0, 24));
                    }
                }
            }
        }

        // Merge and add linkrefs
        let firstLinkRefDefElement: HTMLElement;
        const allLinkRefDefsElement = vditor.ir.element.querySelectorAll("[data-type='link-ref-defs-block']");
        allLinkRefDefsElement.forEach((item: HTMLElement, index) => {
            if (index === 0) {
                firstLinkRefDefElement = item;
            } else {
                firstLinkRefDefElement.insertAdjacentHTML("beforeend", item.innerHTML);
                item.remove();
            }
        });
        if (allLinkRefDefsElement.length > 0) {
            vditor.ir.element.insertAdjacentElement("beforeend", allLinkRefDefsElement[0]);
        }

        // Appended at the end after merging footnotes
        let firstFootnoteElement: HTMLElement;
        const allFootnoteElement = vditor.ir.element.querySelectorAll("[data-type='footnotes-block']");
        allFootnoteElement.forEach((item: HTMLElement, index) => {
            if (index === 0) {
                firstFootnoteElement = item;
            } else {
                firstFootnoteElement.insertAdjacentHTML("beforeend", item.innerHTML);
                item.remove();
            }
        });
        if (allFootnoteElement.length > 0) {
            vditor.ir.element.insertAdjacentElement("beforeend", allFootnoteElement[0]);
        }

        setRangeByWbr(vditor.ir.element, range);
        expandMarker(getEditorRange(vditor), vditor.ir.element);
    });

    let remountScope = spinScope;
    if (!isIRElement) {
        const wbrElement = vditor.ir.element.querySelector("wbr");
        if (wbrElement) {
            remountScope = hasClosestBlock(wbrElement) || vditor.ir.element;
        }
    }

    renderCodeBlocksInScope(vditor, remountScope);
    const activeRange = getEditorRange(vditor);
    if (!autoFocusCreatedBlockAfterSpin(vditor, vditor.ir.element, activeRange, spinBeforeHtml)) {
        focusCmBlockAtCursor(vditor, vditor.ir.element);
    }
    focusEmptyMathBlockAfterSpin(vditor, vditor.ir.element, activeRange, spinBeforeHtml);

    vditor.ir.element.querySelectorAll(".vditor-ir__preview[data-render='2']").forEach((item: HTMLElement) => {
        if (isCmCodeBlock(item.parentElement as HTMLElement)) {
            return;
        }
        if (!remountScope.contains(item)) {
            return;
        }
        processCodeRender(item, vditor);
    });

    scheduleRenderToc(vditor);

    processAfterRender(vditor, {
        enableAddUndoStack: true,
        enableHint: true,
        enableInput: true,
    });
};
