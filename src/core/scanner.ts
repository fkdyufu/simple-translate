import {
  IGNORED_SELECTOR_STRING,
  IGNORED_TAGS,
  INLINE_CODE_TAGS,
  extractElementText,
  extractNodesText,
  isIgnoredNode,
  shouldTranslateText,
} from './text-filter';
import type { LinkTargetInfo, ResolvedSiteRule, TranslationUnit } from './types';

const BLOCK_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'CAPTION',
  'DD',
  'DETAILS',
  'DIALOG',
  'DIV',
  'DL',
  'DT',
  'FIELDSET',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'FORM',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HGROUP',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'SUMMARY',
  'TABLE',
  'TBODY',
  'TD',
  'TFOOT',
  'TH',
  'THEAD',
  'TR',
  'UL',
]);

const SEMANTIC_PROSE_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'BLOCKQUOTE',
  'FIGCAPTION',
  'DT',
  'DD',
  'TD',
  'TH',
  'SUMMARY',
  'CAPTION',
]);

const SKIP_GENERIC_CONTAINERS = new Set(['NAV', 'FOOTER', 'BUTTON']);

/**
 * 当外层块容器内部混排了子 <div>（如菜单按钮、点赞回复栏）与独立行内文本元素时，
 * 允许作为独立叶子翻译单元提取的行内语义标签（如视频卡片 <span class="title">、评论正文 <span>、标题 <a>）。
 */
const GENERIC_LEAF_INLINE_TAGS = new Set([
  'SPAN',
  'A',
  'STRONG',
  'EM',
  'B',
  'I',
  'LABEL',
  'Q',
  'CITE',
]);

const GENERIC_NOISE_TOKENS_REGEX =
  /\b(?:username|user\s+name|nick\s*name|uploader|byline\s+author|channel\s+name|video\s+detail\s+block|action\s+buttons?|more\s+action\s+menu|reply\s+block|comment\s+actions?|comment\s+btn|button\s+class|general\s+btn|thumbs\s+(?:up|down)|vote\s+total|kebab\s+menu|share\s+btn|pagination|breadcrumbs?)\b/;

const NON_PROSE_AUTHOR_CONTEXT_REGEX =
  /\b(?:bio|biography|note|notes|comment|post|article|summary|description|quote)\b/;

export interface ScanOptions {
  rule: ResolvedSiteRule;
  targetLang: string;
  preserveInlineCode: boolean;
  skipTargetLang: boolean;
  nextId: () => string;
  scannedElements: WeakSet<Element>;
  /** 可选：记录已扫描元素的源文本，用于在 SPA 原地复用节点（如 YouTube 评论排序/切视频）时自动重译 */
  scannedTexts?: WeakMap<Element, string>;
}

/**
 * 通用智能 DOM 扫描器：
 * - 若站点规则提供 selectors，则在命中范围内智能识别叶子段落或按 <br> 切分；
 * - 若未提供 selectors，则遍历 root 提取语义叶子块，跳过代码块、数学公式、导航噪点与非目标文本；
 * - 完整兼容多层自定义 Web Components（如 YouTube Polymer ytd-* / yt-*）与异步子节点填充。
 */
export function scanTranslationUnits(
  root: ParentNode,
  options: ScanOptions,
): TranslationUnit[] {
  const units: TranslationUnit[] = [];
  const { rule } = options;

  if (rule.selectors.length > 0) {
    const matchedElements = queryTargets(root, rule.selectors);
    for (const el of matchedElements) {
      if (isExcludedElement(el, rule.excludeSelectors)) continue;
      collectFromSelectedElement(el, options, units);
    }
    return units;
  }

  // Handle dynamic subtree mutations where root itself is a leaf block or an inline child inside one
  if (
    root instanceof HTMLElement &&
    root.tagName !== 'BODY' &&
    root.tagName !== 'HTML' &&
    !hasNestedBlockChildren(root)
  ) {
    const leafCandidate = findNearestLeafBlock(root);
    if (
      leafCandidate &&
      isVisibleElement(leafCandidate) &&
      !isIgnoredNode(leafCandidate) &&
      !isExcludedElement(leafCandidate, rule.excludeSelectors) &&
      !hasGenericNoiseAncestor(leafCandidate)
    ) {
      if (options.rule.splitBr && hasDirectBrOrMixedContent(leafCandidate)) {
        extractSplitBrUnits(leafCandidate, options, units);
      } else {
        tryPushElementUnit(leafCandidate, options, units);
      }
      return units;
    }
  }

  walkGeneric(root, options, units);
  return units;
}

function queryTargets(root: ParentNode, selectors: string[]): HTMLElement[] {
  const results: HTMLElement[] = [];
  const seen = new Set<HTMLElement>();

  for (const selector of selectors) {
    const trimmed = selector.trim();
    if (!trimmed) continue;
    try {
      if (root instanceof HTMLElement) {
        // 1. Check if root itself matches
        if (root.matches(trimmed) && !seen.has(root)) {
          seen.add(root);
          results.push(root);
        }
        // 2. Check if root was added INSIDE a matching target (e.g. Polymer inserting <span> into #content-text)
        const ancestor = root.closest<HTMLElement>(trimmed);
        if (ancestor && !seen.has(ancestor)) {
          seen.add(ancestor);
          results.push(ancestor);
        }
      }
      // 3. Check descendants inside root
      const found = root.querySelectorAll<HTMLElement>(trimmed);
      for (const el of found) {
        if (!seen.has(el)) {
          seen.add(el);
          results.push(el);
        }
      }
    } catch {
      // Ignore invalid user-entered CSS selector gracefully
    }
  }
  return results;
}

function collectFromSelectedElement(
  el: HTMLElement,
  options: ScanOptions,
  units: TranslationUnit[],
): void {
  if (!isVisibleElement(el) || isIgnoredNode(el)) return;
  if (hasScannedAncestor(el, options.scannedElements)) return;

  // If splitBr is enabled and the selected container has direct <br> or mixed inline/block children,
  // extract inline runs cleanly AND recursively scan nested block children.
  if (options.rule.splitBr && hasDirectBrOrMixedContent(el)) {
    extractSplitBrUnits(el, options, units);
    return;
  }

  // If the matched element contains nested block children (e.g. ".markdown-body" or "article"),
  // walk inside it instead of collapsing the entire container into one giant block.
  if (hasNestedBlockChildren(el)) {
    // Handle direct leading bare text before nested blocks (common on forums like HN .commtext)
    if (hasDirectMeaningfulText(el)) {
      extractSplitBrUnits(el, options, units);
      return;
    }
    walkGeneric(el, options, units, true);
    return;
  }

  tryPushElementUnit(el, options, units);
}

function walkGeneric(
  node: ParentNode,
  options: ScanOptions,
  units: TranslationUnit[],
  insideExplicitScope = false,
): void {
  const children = Array.from(node.children);
  for (const child of children) {
    if (!(child instanceof HTMLElement)) continue;
    if (!isVisibleElement(child) || isIgnoredNode(child)) continue;
    if (isExcludedElement(child, options.rule.excludeSelectors)) continue;

    if (!insideExplicitScope && SKIP_GENERIC_CONTAINERS.has(child.tagName)) {
      continue;
    }

    if (!insideExplicitScope && isGenericNoiseElement(child)) {
      continue;
    }

    if (INLINE_CODE_TAGS.has(child.tagName)) continue;

    if (options.rule.splitBr && hasDirectBrOrMixedContent(child)) {
      extractSplitBrUnits(child, options, units, insideExplicitScope);
      continue;
    }

    if (hasNestedBlockChildren(child)) {
      if (hasDirectMeaningfulText(child)) {
        extractSplitBrUnits(child, options, units, insideExplicitScope);
      } else {
        walkGeneric(child, options, units, insideExplicitScope);
      }
      continue;
    }

    // Leaf block element, leaf Custom Element, or standalone inline text element beside block siblings
    if (
      SEMANTIC_PROSE_TAGS.has(child.tagName) ||
      BLOCK_TAGS.has(child.tagName) ||
      isCustomElementTag(child.tagName) ||
      GENERIC_LEAF_INLINE_TAGS.has(child.tagName)
    ) {
      tryPushElementUnit(child, options, units);
    }
  }
}

/**
 * 将容器内由 <br> 或嵌套块元素分隔的连续行内节点切分为独立 TranslationUnit，
 * 每个段落挂载在对应行内片段最后一个节点之后，完全不破坏原有文本节点。
 */
export function extractSplitBrUnits(
  container: HTMLElement,
  options: ScanOptions,
  units: TranslationUnit[],
  insideExplicitScope = true,
): void {
  if (options.scannedElements.has(container)) return;
  if (container.querySelector(':scope > [data-tp-injected]')) {
    options.scannedElements.add(container);
    return;
  }
  options.scannedElements.add(container);

  let inlineRun: Node[] = [];

  const flushInlineRun = () => {
    if (inlineRun.length === 0) return;
    const text = extractNodesText(inlineRun, {
      preserveInlineCode: options.preserveInlineCode,
    });
    if (
      shouldTranslateText(text, {
        targetLang: options.targetLang,
        skipTargetLang: options.skipTargetLang,
      })
    ) {
      const mountAfterNode = findLastAnchorNode(inlineRun);
      units.push({
        id: options.nextId(),
        element: container,
        sourceText: text,
        insertMode: 'append',
        mountAfterNode,
      });
    }
    inlineRun = [];
  };

  for (const child of Array.from(container.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const el = child as HTMLElement;
      if (isIgnoredNode(el)) continue;

      if (el.tagName === 'BR') {
        flushInlineRun();
        continue;
      }

      if (BLOCK_TAGS.has(el.tagName)) {
        flushInlineRun();
        if (
          !isExcludedElement(el, options.rule.excludeSelectors) &&
          (insideExplicitScope || !isGenericNoiseElement(el))
        ) {
          if (options.rule.splitBr && hasDirectBrOrMixedContent(el)) {
            extractSplitBrUnits(el, options, units, insideExplicitScope);
          } else if (hasNestedBlockChildren(el)) {
            walkGeneric(el, options, units, insideExplicitScope);
          } else {
            tryPushElementUnit(el, options, units);
          }
        }
        continue;
      }
    }

    inlineRun.push(child);
  }

  flushInlineRun();
}

function tryPushElementUnit(
  el: HTMLElement,
  options: ScanOptions,
  units: TranslationUnit[],
): void {
  const hasInjected =
    Boolean(el.querySelector(':scope > [data-tp-injected]')) ||
    Boolean(
      el.hasAttribute('data-tp-source-after') &&
        el.nextElementSibling?.hasAttribute('data-tp-injected'),
    );

  if (options.scannedElements.has(el) || hasInjected) {
    if (!options.scannedTexts) {
      options.scannedElements.add(el);
      return;
    }
    const prevText = options.scannedTexts.get(el);
    const currentText = extractElementText(el, {
      preserveInlineCode: options.preserveInlineCode,
    });
    if (prevText === undefined || prevText === currentText) {
      options.scannedElements.add(el);
      return;
    }
    // Host element was recycled in-place by SPA (e.g. YouTube comment sort or video navigation)
    cleanupRecycledElement(el);
    options.scannedElements.delete(el);
    options.scannedTexts.delete(el);
  }

  const text = extractElementText(el, {
    preserveInlineCode: options.preserveInlineCode,
  });

  if (
    !shouldTranslateText(text, {
      targetLang: options.targetLang,
      skipTargetLang: options.skipTargetLang,
    })
  ) {
    return;
  }

  options.scannedElements.add(el);
  options.scannedTexts?.set(el, text);
  const link = detectPreservableLink(el, options.rule.insertMode);

  units.push({
    id: options.nextId(),
    element: el,
    sourceText: text,
    insertMode: options.rule.insertMode,
    link,
  });
}

function cleanupRecycledElement(el: HTMLElement): void {
  el.querySelectorAll(':scope > [data-tp-injected]').forEach((n) => n.remove());
  if (
    el.hasAttribute('data-tp-source-after') &&
    el.nextElementSibling?.hasAttribute('data-tp-injected')
  ) {
    el.nextElementSibling.remove();
  }
  el.removeAttribute('data-tp-ready');
  el.removeAttribute('data-tp-host');
  el.removeAttribute('data-tp-source-after');
}

export function extractSafeLink(anchor: HTMLAnchorElement): LinkTargetInfo | undefined {
  const rawHref = anchor.getAttribute('href')?.trim() ?? '';
  if (!rawHref) return undefined;
  if (/^(javascript|data|vbscript):/i.test(rawHref)) return undefined;
  return {
    href: anchor.href || rawHref,
    target: anchor.getAttribute('target') || undefined,
    rel: anchor.getAttribute('rel') || undefined,
  };
}

function detectPreservableLink(
  el: HTMLElement,
  insertMode: ResolvedSiteRule['insertMode'],
): LinkTargetInfo | undefined {
  if (el.tagName === 'A') {
    // If mounted inside <a>, <a> itself stays clickable; if mounted after <a>, preserve link on sibling
    return insertMode === 'after' ? extractSafeLink(el as HTMLAnchorElement) : undefined;
  }

  // Common heading/card pattern: <h2><a href="...">Article Title</a></h2>
  const anchors = el.querySelectorAll<HTMLAnchorElement>(':scope > a[href]');
  if (anchors.length === 1 && el.children.length === 1) {
    const soleAnchor = anchors[0];
    if (soleAnchor) {
      const totalLen = (el.textContent ?? '').trim().length;
      const anchorLen = (soleAnchor.textContent ?? '').trim().length;
      if (totalLen > 0 && anchorLen / totalLen >= 0.85) {
        return extractSafeLink(soleAnchor);
      }
    }
  }
  return undefined;
}

function findLastAnchorNode(nodes: Node[]): Node | undefined {
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    if (!n) continue;
    if (n.nodeType === Node.TEXT_NODE && !(n.nodeValue ?? '').trim()) {
      continue;
    }
    return n;
  }
  return nodes[nodes.length - 1];
}

function isCustomElementTag(tagName: string): boolean {
  return tagName.includes('-');
}

function findNearestLeafBlock(el: HTMLElement): HTMLElement | null {
  let curr: HTMLElement | null = el;
  while (curr && curr.tagName !== 'BODY' && curr.tagName !== 'HTML') {
    if (
      SEMANTIC_PROSE_TAGS.has(curr.tagName) ||
      BLOCK_TAGS.has(curr.tagName) ||
      isCustomElementTag(curr.tagName)
    ) {
      return hasNestedBlockChildren(curr) ? null : curr;
    }
    if (
      GENERIC_LEAF_INLINE_TAGS.has(curr.tagName) &&
      curr.parentElement &&
      hasNestedBlockChildren(curr.parentElement) &&
      !hasDirectMeaningfulText(curr.parentElement)
    ) {
      return curr;
    }
    curr = curr.parentElement;
  }
  return null;
}

function isGenericNoiseElement(el: Element): boolean {
  const rel = (el.getAttribute('rel') ?? '').trim().toLowerCase();
  if (rel === 'author') return true;
  const itemprop = (el.getAttribute('itemprop') ?? '').trim().toLowerCase();
  if (itemprop === 'author') return true;

  const role = (el.getAttribute('role') ?? '').trim().toLowerCase();
  if (
    role === 'button' ||
    role === 'menu' ||
    role === 'menubar' ||
    role === 'toolbar' ||
    role === 'tablist'
  ) {
    return true;
  }

  const cls = typeof el.className === 'string' ? el.className : '';
  const id = el.id || '';
  if (!cls && !id) return false;

  const normalizedTokens = `${cls} ${id}`
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .toLowerCase();

  if (GENERIC_NOISE_TOKENS_REGEX.test(normalizedTokens)) {
    return true;
  }

  if (
    /\bauthor\b/.test(normalizedTokens) &&
    !NON_PROSE_AUTHOR_CONTEXT_REGEX.test(normalizedTokens) &&
    (el.textContent ?? '').trim().length <= 50
  ) {
    return true;
  }

  return false;
}

function hasGenericNoiseAncestor(el: HTMLElement): boolean {
  let curr: HTMLElement | null = el;
  while (curr && curr.tagName !== 'BODY' && curr.tagName !== 'HTML') {
    if (SKIP_GENERIC_CONTAINERS.has(curr.tagName) || isGenericNoiseElement(curr)) {
      return true;
    }
    curr = curr.parentElement;
  }
  return false;
}

function hasScannedAncestor(
  el: HTMLElement,
  scannedElements: WeakSet<Element>,
): boolean {
  let curr = el.parentElement;
  while (curr) {
    if (scannedElements.has(curr)) return true;
    curr = curr.parentElement;
  }
  return false;
}

function hasNestedBlockChildren(el: HTMLElement): boolean {
  // Traverse descendants (with a cap for huge containers) so multi-level Web Component wrappers
  // like <div id="content"><ytd-page-manager><ytd-watch-flexy><div id="columns"> never trap recursion.
  const stack: Element[] = Array.from(el.children);
  let visited = 0;
  let directCustomChildren = 0;

  for (const child of stack) {
    if (!isIgnoredNode(child) && isCustomElementTag(child.tagName)) {
      directCustomChildren++;
    }
  }

  const isProseTag = SEMANTIC_PROSE_TAGS.has(el.tagName);
  const hasOwnText = hasDirectMeaningfulText(el);
  if (!isProseTag && !hasOwnText && directCustomChildren >= 2) {
    return true;
  }

  while (stack.length > 0 && visited < 160) {
    const curr = stack.pop()!;
    if (isIgnoredNode(curr)) continue;
    visited++;

    if (BLOCK_TAGS.has(curr.tagName)) {
      return true;
    }

    if (!isProseTag && !hasOwnText && isCustomElementTag(curr.tagName)) {
      for (const sub of Array.from(curr.children)) {
        if (!isIgnoredNode(sub) && isCustomElementTag(sub.tagName)) {
          return true;
        }
      }
    }

    for (const sub of Array.from(curr.children)) {
      stack.push(sub);
    }
  }

  return false;
}

function hasDirectBrOrMixedContent(el: HTMLElement): boolean {
  let hasBr = false;
  let hasBlock = false;
  let hasText = false;

  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE && (child.nodeValue ?? '').trim().length >= 2) {
      hasText = true;
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const childEl = child as HTMLElement;
      if (childEl.tagName === 'BR') {
        hasBr = true;
      } else if (BLOCK_TAGS.has(childEl.tagName)) {
        hasBlock = true;
      } else if (!isIgnoredNode(childEl) && (childEl.textContent ?? '').trim().length >= 2) {
        hasText = true;
      }
    }
  }

  return (hasBr && hasText) || (hasBlock && hasText);
}

function hasDirectMeaningfulText(el: HTMLElement): boolean {
  let directLen = 0;
  for (const child of Array.from(el.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      directLen += (child.nodeValue ?? '').trim().length;
      if (directLen >= 4) return true;
    }
  }
  return false;
}

export function isExcludedElement(
  el: Element,
  excludeSelectors: string[],
): boolean {
  if (IGNORED_TAGS.has(el.tagName)) return true;
  if (el.closest(IGNORED_SELECTOR_STRING)) return true;

  for (const sel of excludeSelectors) {
    const trimmed = sel.trim();
    if (!trimmed) continue;
    try {
      if (el.matches(trimmed) || el.closest(trimmed)) {
        return true;
      }
    } catch {
      // Ignore invalid selector
    }
  }
  return false;
}

function isVisibleElement(el: HTMLElement): boolean {
  if (el.hidden || el.closest('[hidden]')) return false;
  if (el.style?.display === 'none' || el.style?.visibility === 'hidden') {
    return false;
  }
  return true;
}
