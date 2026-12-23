const STYLE_ID = 'office-git-diff';
const RENDERERS = { wysiwyg: 'Md2VditorDOM', ir: 'Md2VditorIRDOM' };
// Two modified blocks sharing fewer words than this are a removal and an addition, not an edit.
const MIN_SIMILARITY = 0.3;
// shortcut: larger comparisons keep the block highlight only, use a linear-space diff if that is missed.
const MAX_COMPARISONS = 4_000_000;

/** Index pairs of the longest common subsequence of `a` and `b`. */
function commonPairs(a, b) {
  const pairs = [];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) {
    pairs.push([start, start]);
    start++;
  }
  let aEnd = a.length;
  let bEnd = b.length;
  while (aEnd > start && bEnd > start && a[aEnd - 1] === b[bEnd - 1]) {
    aEnd--;
    bEnd--;
  }
  const n = aEnd - start;
  const m = bEnd - start;
  if (n * m <= MAX_COMPARISONS) {
    const width = m + 1;
    // lcs[i * width + j]: LCS length of a[start + i..] and b[start + j..].
    const lcs = new Uint32Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i * width + j] = a[start + i] === b[start + j]
          ? lcs[(i + 1) * width + j + 1] + 1
          : Math.max(lcs[(i + 1) * width + j], lcs[i * width + j + 1]);
      }
    }
    for (let i = 0, j = 0; i < n && j < m;) {
      if (a[start + i] === b[start + j]) pairs.push([start + i++, start + j++]);
      else if (lcs[(i + 1) * width + j] < lcs[i * width + j + 1]) j++;
      else i++;
    }
  }
  for (let k = 0; aEnd + k < a.length; k++) pairs.push([aEnd + k, bEnd + k]);
  return pairs;
}

/** Indexes of `own` that are not part of the longest common subsequence with `other`. */
export function changedIndexes(own, other) {
  const common = new Set(commonPairs(own, other).map(([i]) => i));
  return own.map((_, i) => i).filter(i => !common.has(i));
}

/** Share of the words two texts have in common, from 0 to 1. */
function similarity(a, b) {
  const counts = new Map();
  for (const word of a) counts.set(word, (counts.get(word) ?? 0) + 1);
  let common = 0;
  for (const word of b) {
    const count = counts.get(word);
    if (count) {
      common++;
      counts.set(word, count - 1);
    }
  }
  return 2 * common / (a.length + b.length || 1);
}

/** In-order pairs of the modified blocks that resemble each other most. */
function similarPairs(a, b) {
  if (a.length * b.length > 10_000) return [];
  const scores = a.map(x => b.map(y => {
    const score = x.tag === y.tag ? similarity(x.words, y.words) : 0;
    return score < MIN_SIMILARITY ? 0 : score;
  }));
  const best = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], scores[i][j] && scores[i][j] + best[i + 1][j + 1]);
    }
  }
  const pairs = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (best[i][j] === best[i + 1][j]) i++;
    else if (best[i][j] === best[i][j + 1]) j++;
    else pairs.push([i++, j++]);
  }
  return pairs;
}

/**
 * Rows of a side by side view. `a` and `b` are block indexes, undefined where a side has no block.
 * `edited` marks two versions of the same block, whose words are worth comparing.
 */
export function alignUnits(a, b) {
  const rows = [];
  let i = 0;
  let j = 0;
  const pushChanged = (aEnd, bEnd) => {
    while (i < aEnd || j < bEnd) {
      rows.push({ a: i < aEnd ? i++ : undefined, b: j < bEnd ? j++ : undefined, changed: true });
    }
  };
  for (const [nextA, nextB] of [...commonPairs(a.map(unit => unit.key), b.map(unit => unit.key)), [a.length, b.length]]) {
    const [fromA, fromB] = [i, j];
    for (const [x, y] of similarPairs(a.slice(i, nextA), b.slice(j, nextB))) {
      pushChanged(fromA + x, fromB + y);
      rows.push({ a: i++, b: j++, changed: true, edited: true });
    }
    pushChanged(nextA, nextB);
    if (nextA < a.length && nextB < b.length) rows.push({ a: i++, b: j++, changed: false });
  }
  return rows;
}

const plain = text => text.replace(/[^\p{L}\p{N}]/gu, '');

/** Source line of each block, found by its text in document order. Undefined when it cannot be found. */
export function sourceLines(source, blocks) {
  const lines = source.split(/\r\n|\r|\n/);
  // The editor renders list markers and check boxes without their text.
  const plainLines = lines.map(line => plain(line.replace(/^[\s>]*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s)?/, '')));
  let next = 0;
  return blocks.map(({ kind, text }) => {
    const wanted = plain(text);
    let found;
    if (kind === 'code') found = lines.findIndex((line, i) => i >= next && /^[\s>]*(```|~~~)/.test(line));
    else if (kind === 'rule') found = lines.findIndex((line, i) => i >= next && /^\s*([-*_])(\s*\1){2,}\s*$/.test(line));
    else found = plainLines.findIndex((line, i) => i >= next && line && wanted.startsWith(line));
    if (found < 0) return undefined;
    next = found + 1;
    if (kind === 'code') {
      const fence = lines[found].match(/```+|~~~+/)[0];
      const end = lines.findIndex((line, i) => i >= next && line.replace(/^[\s>]*/, '').startsWith(fence));
      if (end >= 0) next = end + 1;
    } else if (kind !== 'rule') {
      // Skips the other lines of the block, so that a repeated text matches its own block.
      let rest = wanted.slice(plainLines[found].length);
      while (rest && next < lines.length && rest.startsWith(plainLines[next])) rest = rest.slice(plainLines[next++].length);
    }
    return found + 1;
  });
}

// Attributes that change without the content changing, such as list numbering, are ignored.
const unitKey = (block, unit) => `${block.tagName}${unit.outerHTML.replace(/ data-marker="[^"]*"/g, '')}`;

const codeOf = element => element.querySelector('.cm-content') ?? element.querySelector('pre code');
// A code block also holds a header and a preview, which are not its source.
const contentOf = unit => (unit.kind === 'code' && codeOf(unit.element)) || unit.element;

/** Highlightable units of a document, with selectors relative to `.vditor-reset`. */
function splitUnits(root) {
  const units = [];
  // The editor inserts a hidden vditor-editor-boundary span around the blocks, which the lute output lacks.
  const blocks = [...root.children].filter(child => !child.classList.contains('vditor-editor-boundary'));
  blocks.forEach((block, i) => {
    const blockSelector = `>:nth-child(${i + 1} of :not(.vditor-editor-boundary))`;
    const add = (element, selector, isLast) => units.push({
      block, element, tag: element.tagName,
      // The space after the last item of a block goes after the block.
      spaced: isLast ? block : element,
      spacedSelector: isLast ? blockSelector : selector,
      kind: block.dataset.type === 'code-block' ? 'code' : block.tagName === 'HR' ? 'rule' : undefined,
    });
    if (block.tagName === 'UL' || block.tagName === 'OL') {
      const items = [...block.children];
      items.forEach((item, j) => add(item, `${blockSelector}>:nth-child(${j + 1})`, j === items.length - 1));
    } else if (block.tagName === 'TABLE') {
      const rows = [...block.rows];
      rows.forEach((row, j) => add(
        row,
        `${blockSelector}>${row.parentElement.tagName.toLowerCase()}>:nth-child(${row.sectionRowIndex + 1})`,
        j === rows.length - 1,
      ));
    } else {
      add(block, blockSelector, true);
    }
  });
  return units;
}

/** Words and punctuation marks of an element, read per text node: table cells have no space between them. */
function wordsIn(root) {
  const words = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    for (const { 0: text, index } of node.data.matchAll(/[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_\u200b]/gu)) {
      words.push({ node, start: index, end: index + text.length, text });
    }
  }
  return words;
}

function parseUnits(lute, method, markdown) {
  const template = document.createElement('template');
  template.innerHTML = lute[method](markdown);
  return splitUnits(template.content).map(unit => ({
    ...unit,
    key: unitKey(unit.block, unit.element),
    words: wordsIn(contentOf(unit)).map(word => word.text),
  }));
}

/** Areas of the words of `root` that are missing from `otherWords`, one per run of words and line. */
function changedRects(root, otherWords) {
  const words = wordsIn(root);
  const rects = [];
  const range = document.createRange();
  let previous;
  for (const index of changedIndexes(words.map(word => word.text), otherWords)) {
    const { node, start, end } = words[index];
    range.setStart(node, start);
    range.setEnd(node, end);
    for (const { left, right, top, bottom } of range.getClientRects()) {
      const last = rects.at(-1);
      // The limit covers a space but not the padding between two table cells.
      if (previous === index - 1 && last && Math.abs(last.top - top) < 4 && left >= last.left && left - last.right < 10) {
        last.right = right;
        last.bottom = Math.max(last.bottom, bottom);
      } else {
        rects.push({ left, right, top, bottom });
      }
    }
    previous = index;
  }
  return rects;
}

const createDiv = (className, style = {}) => {
  const div = document.createElement('div');
  div.className = className;
  Object.assign(div.style, style);
  return div;
};
const px = value => `${value}px`;

/** Shows the document as one side of a split diff, on a layer above the editor whose DOM is left untouched. */
export function bindGitDiff(handler, editor) {
  const style = document.createElement('style');
  style.id = STYLE_ID;
  document.head.appendChild(style);
  const content = document.querySelector('#vditor .vditor-content');
  const layer = createDiv('git-diff-layer');
  layer.setAttribute('aria-hidden', 'true');
  const header = createDiv('git-diff-header');

  let diff;
  let peerLayout;
  let sentLayout;
  // Space added so far: before the first block, then after each block.
  let lead = 0;
  let extras = [];
  let revealed = false;
  let syncedTop = 0;
  let frame;
  let typing;

  const editorElement = () => editor.vditor[editor.vditor.currentMode]?.element;

  /** Positions of the blocks as they would be without the added space. */
  const measure = (root, units) => {
    const origin = root.getBoundingClientRect().top - root.scrollTop;
    let shift = lead;
    const boxes = units.map((unit, i) => {
      const rect = unit.element.getBoundingClientRect();
      const spaced = unit.spaced.getBoundingClientRect();
      const extra = extras[i] ?? 0;
      const box = {
        top: rect.top - origin - shift,
        // The first row of a table starts below the border of its block.
        blockTop: unit.block.getBoundingClientRect().top - origin - shift,
        spacedBottom: spaced.bottom - origin - shift - (unit.spaced.tagName === 'TR' ? extra : 0),
      };
      shift += extra;
      return box;
    });
    return {
      boxes,
      layout: {
        tops: boxes.map(box => box.top),
        // Half of the space above each block, which its band covers.
        gaps: boxes.map(({ top }, i) => Math.min(8, Math.max(0, i > 0 ? (top - boxes[i - 1].spacedBottom) / 2 : 8))),
        end: boxes.length ? boxes.at(-1).spacedBottom : 0,
      },
    };
  };

  const addSpace = (units, boxes) => {
    const reset = `.vditor-${editor.vditor.currentMode}>.vditor-reset`;
    const rules = [`body { --diff-lead: ${lead}px; }`];
    units.forEach((unit, i) => {
      if (!extras[i]) return;
      const { top, spacedBottom } = boxes[i];
      const next = boxes[i + 1];
      const nextTop = next && (units[i + 1].block === unit.block ? next.top : next.blockTop);
      const declaration = unit.spaced.tagName === 'TR'
        ? `height: ${spacedBottom - top + extras[i]}px`
        : `margin-bottom: ${(nextTop ?? spacedBottom) - spacedBottom + extras[i]}px`;
      rules.push(`${reset}${unit.spacedSelector} { ${declaration} !important; }`);
    });
    const css = rules.join('\n');
    if (style.textContent !== css) style.textContent = css;
  };

  const draw = (root, units, rows) => {
    const canvas = createDiv('git-diff-canvas');
    const edge = row => row.top - Math.max(sentLayout.gaps[row.own] ?? 0, peerLayout?.gaps[row.peer] ?? 0);
    rows.forEach((row, r) => {
      const top = edge(row);
      const bottom = r + 1 < rows.length ? edge(rows[r + 1]) : row.top + row.height + 8;
      if (row.changed) {
        canvas.append(createDiv(row.own === undefined ? 'git-diff-filler' : 'git-diff-row', { top: px(top), height: px(bottom - top) }));
      }
      const line = diff.lines[row.own];
      if (line) {
        const { lineHeight, paddingTop } = getComputedStyle(units[row.own].element.cells?.[0] ?? units[row.own].element);
        const number = createDiv(`git-diff-number${row.changed ? ' git-diff-number--changed' : ''}`, {
          top: px(row.top + parseFloat(paddingTop)), lineHeight: px(parseFloat(lineHeight) || 24),
        });
        number.textContent = line;
        canvas.append(number);
      }
    });

    const rootRect = root.getBoundingClientRect();
    for (const row of rows) {
      if (!row.edited) continue;
      for (const { left, right, top, bottom } of changedRects(contentOf(units[row.own]), diff.other[row.peer].words)) {
        canvas.append(createDiv('git-diff-word', {
          top: px(top - rootRect.top + root.scrollTop - 1), left: px(left - rootRect.left - 1),
          width: px(right - left + 2), height: px(bottom - top + 2),
        }));
      }
    }

    layer.style.width = px(root.clientWidth);
    layer.replaceChildren(canvas);
    // Bound to the scroll position by the compositor: a scroll listener would lag behind the text.
    const maxScroll = root.scrollHeight - root.clientHeight;
    if (maxScroll > 0) {
      canvas.animate(
        [{ transform: 'none' }, { transform: `translateY(${-maxScroll}px)` }],
        { timeline: new ScrollTimeline({ source: root }), fill: 'both' },
      );
    }
  };

  const render = () => {
    frame = undefined;
    const root = editorElement();
    if (!diff || !root?.clientWidth) return;
    // An empty document still shows an empty paragraph.
    const units = diff.own.length ? splitUnits(root) : [];
    // The editor is ahead of the host: the next message brings the matching text.
    if (units.length !== diff.own.length) return;
    const { boxes, layout } = measure(root, units);
    const isNew = !sentLayout || sentLayout.tops.length !== layout.tops.length || Math.abs(sentLayout.end - layout.end) >= 1
      || layout.tops.some((top, i) => Math.abs(top - sentLayout.tops[i]) >= 1);
    if (isNew) {
      sentLayout = layout;
      handler.emit('gitDiffLayout', layout);
    }
    // The other side is about to send the layout of its new content.
    if (peerLayout && peerLayout.tops.length !== diff.other.length) return;

    const span = (side, i) => (side && i !== undefined ? (side.tops[i + 1] ?? side.end) - side.tops[i] : 0);
    const firstTop = Math.max(layout.tops[0] ?? 0, peerLayout?.tops[0] ?? 0);
    lead = firstTop - (layout.tops[0] ?? 0);
    extras = units.map(() => 0);
    let top = firstTop;
    let last;
    const rows = diff.rows.map(row => {
      const ownHeight = span(layout, row.own);
      const height = Math.max(ownHeight, span(peerLayout, row.peer));
      last = row.own ?? last;
      if (last === undefined) lead += height;
      else extras[last] += height - ownHeight;
      const placed = { ...row, top, height };
      top += height;
      return placed;
    });
    addSpace(units, boxes);
    draw(root, units, rows);

    if (!revealed && peerLayout) {
      revealed = true;
      const firstChange = rows.find(row => row.changed);
      if (firstChange && firstChange.top > root.clientHeight * 0.75) root.scrollTop = firstChange.top - root.clientHeight / 4;
    }
  };
  const scheduleRender = () => {
    frame ??= requestAnimationFrame(render);
  };

  // Code blocks, images and diagrams get their final size after the document has loaded.
  const resizeObserver = new ResizeObserver(scheduleRender);
  const observe = () => {
    resizeObserver.disconnect();
    resizeObserver.observe(content);
    const root = editorElement();
    if (root) for (const child of [root, ...root.children]) resizeObserver.observe(child);
  };
  new MutationObserver(records => {
    if (!diff || records.every(record => layer.contains(record.target))) return;
    if (records.some(record => record.target === editorElement())) observe();
    // A layout reads every block: keep it out of the way of typing.
    clearTimeout(typing);
    typing = setTimeout(scheduleRender, 100);
  }).observe(content, { childList: true, characterData: true, subtree: true });

  handler.on('gitDiff', ({ role, fileName, own, other, peerLayout: layout }) => {
    const { lute, currentMode } = editor.vditor;
    const method = RENDERERS[currentMode];
    if (!method) return;
    if (!diff) {
      document.body.dataset.gitDiff = role;
      content.before(header);
      content.append(layer);
    }
    const ownUnits = parseUnits(lute, method, own);
    const otherUnits = parseUnits(lute, method, other);
    // Both sides must compute the same rows, so they compare the documents in the same order.
    const isFirst = role === 'original' || (role === 'changed' && own < other);
    const rows = isFirst ? alignUnits(ownUnits, otherUnits) : alignUnits(otherUnits, ownUnits);
    // The markup of the instant rendering mode keeps the Markdown syntax, like the source lines.
    const sourceUnits = currentMode === 'ir' ? ownUnits : parseUnits(lute, RENDERERS.ir, own);
    diff = {
      own: ownUnits,
      other: otherUnits,
      rows: rows.map(({ a, b, ...row }) => ({ ...row, own: isFirst ? a : b, peer: isFirst ? b : a })),
      lines: sourceUnits.length === ownUnits.length
        ? sourceLines(own, sourceUnits.map(unit => ({ kind: unit.kind, text: unit.element.textContent })))
        : [],
    };
    peerLayout = layout ?? peerLayout;

    const name = document.createElement('span');
    name.textContent = fileName;
    header.replaceChildren(name);
    if (role === 'modified') {
      const [ownLines, otherLines] = [own, other].map(text => text.split(/\r\n|\r|\n/));
      const added = document.createElement('span');
      added.className = 'git-diff-added';
      added.textContent = `+${changedIndexes(ownLines, otherLines).length}`;
      const removed = document.createElement('span');
      removed.className = 'git-diff-removed';
      removed.textContent = `\u2212${changedIndexes(otherLines, ownLines).length}`;
      header.append(added, removed);
    }
    observe();
    scheduleRender();
  });

  handler.on('gitDiffLayout', layout => {
    peerLayout = layout;
    scheduleRender();
  });

  content.addEventListener('scroll', event => {
    if (!diff || event.target !== editorElement() || Math.abs(event.target.scrollTop - syncedTop) < 1) return;
    syncedTop = event.target.scrollTop;
    handler.emit('gitDiffScroll', syncedTop);
  }, true);
  handler.on('gitDiffScroll', top => {
    const root = editorElement();
    if (!root) return;
    root.scrollTop = top;
    // Read back: the position is clamped when this side is shorter.
    syncedTop = root.scrollTop;
  });

  handler.emit('queryGitDiff');
}
