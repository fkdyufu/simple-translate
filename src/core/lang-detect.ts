import {
  IGNORED_TAGS,
  isAlreadyTargetLanguage,
  isIgnoredNode,
  normalizeWhitespace,
  shouldTranslateText,
} from './text-filter';

export interface PageLanguageReport {
  hasForeignContent: boolean;
  foreignBlocks: number;
  foreignChars: number;
  targetChars: number;
  ready: boolean;
}

const BOILERPLATE_SELECTOR =
  'nav, footer, [role="navigation"], #movie_player, ytd-masthead, tp-yt-app-drawer, ytd-mini-guide-renderer, pre, code, script, style, noscript, svg, math, [translate="no"], .notranslate, [data-tp-injected], [data-tp-injected-ui]';

const BLOCK_BOUNDARY_TAGS = new Set([
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'LI',
  'TD',
  'TH',
  'DT',
  'DD',
  'BLOCKQUOTE',
  'FIGCAPTION',
  'SUMMARY',
  'ARTICLE',
  'SECTION',
  'DIV',
  'MAIN',
]);

/**
 * 基于 TreeWalker 全标签文本抽样的外文/混排网页检测器：
 * - 不局限于 <p>，可覆盖 <td>（如 Hacker News）、<span>、<a>、自定义 Web Components 等任意排版；
 * - 纯中文网站（即使误写了 <html lang="en"> 且夹杂 React/TypeScript 等术语）自动隐藏；
 * - 外文网页及中英混排网页（即使 <html lang="zh-CN">）自动显示。
 */
export function detectForeignContentOnPage(
  doc: Document,
  targetLang: string,
): PageLanguageReport {
  const body = doc.body;
  const htmlIsForeign = checkHtmlLangIsForeign(doc, targetLang);

  if (!body) {
    return {
      hasForeignContent: htmlIsForeign,
      foreignBlocks: 0,
      foreignChars: 0,
      targetChars: 0,
      ready: false,
    };
  }

  // Group visible text nodes by their nearest block container so inline links/spans form complete sentences
  const blockTexts = new Map<HTMLElement, string[]>();
  const walker = doc.createTreeWalker(body, NodeFilter.SHOW_TEXT);

  let textNode: Node | null;
  let collectedNodes = 0;

  while ((textNode = walker.nextNode()) !== null) {
    if (collectedNodes >= 350) break;
    const raw = (textNode.nodeValue ?? '').trim();
    if (!raw) continue;

    const parent = textNode.parentElement;
    if (!parent) continue;
    if (IGNORED_TAGS.has(parent.tagName) || isIgnoredNode(parent)) continue;
    if (parent.closest(BOILERPLATE_SELECTOR)) continue;
    if (isHiddenAncestry(parent)) continue;

    const container = findNearestBlock(parent, body);
    const list = blockTexts.get(container);
    if (list) {
      list.push(raw);
    } else {
      if (blockTexts.size >= 70) break;
      blockTexts.set(container, [raw]);
    }
    collectedNodes++;
  }

  let foreignBlocks = 0;
  let foreignChars = 0;
  let targetChars = 0;

  for (const parts of blockTexts.values()) {
    const text = normalizeWhitespace(parts.join(' '));
    if (text.length < 8) continue;
    if (!shouldTranslateText(text, { targetLang, skipTargetLang: false })) {
      continue;
    }

    if (isAlreadyTargetLanguage(text, targetLang)) {
      targetChars += text.length;
    } else {
      const words = text.split(/\s+/).filter(Boolean).length;
      if (text.length >= 20 && (words >= 3 || text.length >= 30)) {
        foreignBlocks++;
        foreignChars += text.length;
      } else if (text.length >= 12 && words >= 2) {
        foreignChars += text.length;
      }
    }

    if (foreignChars + targetChars >= 4500) break;
  }

  const totalChars = foreignChars + targetChars;

  // SPA skeleton still loading
  if (totalChars < 20 && foreignBlocks === 0) {
    return {
      hasForeignContent: htmlIsForeign,
      foreignBlocks,
      foreignChars,
      targetChars,
      ready: false,
    };
  }

  const foreignRatio = totalChars > 0 ? foreignChars / totalChars : 0;

  // Show capsule if:
  // 1. >= 2 distinct foreign sentences/blocks (covers mixed feeds like X/Reddit/GitHub), OR
  // 2. >= 80 chars of foreign text (covers a quoted English paragraph in a Chinese post), OR
  // 3. >= 18% of visible prose is foreign, OR
  // 4. <html lang> explicitly declares a foreign language AND page doesn't have dominant target-lang prose (< 80 chars)
  const hasForeignContent =
    foreignBlocks >= 2 ||
    foreignChars >= 80 ||
    (totalChars >= 20 && foreignRatio >= 0.18) ||
    (htmlIsForeign && targetChars < 80 && foreignChars > 0);

  return {
    hasForeignContent,
    foreignBlocks,
    foreignChars,
    targetChars,
    ready: true,
  };
}

function findNearestBlock(el: HTMLElement, fallback: HTMLElement): HTMLElement {
  let curr: HTMLElement | null = el;
  while (curr && curr !== fallback) {
    if (BLOCK_BOUNDARY_TAGS.has(curr.tagName) || curr.tagName.includes('-')) {
      return curr;
    }
    curr = curr.parentElement;
  }
  return fallback;
}

function isHiddenAncestry(el: HTMLElement): boolean {
  let curr: HTMLElement | null = el;
  let depth = 0;
  while (curr && depth < 6) {
    if (
      curr.hidden ||
      curr.getAttribute('aria-hidden') === 'true' ||
      curr.style?.display === 'none' ||
      curr.style?.visibility === 'hidden'
    ) {
      return true;
    }
    curr = curr.parentElement;
    depth++;
  }
  return false;
}

function checkHtmlLangIsForeign(doc: Document, targetLang: string): boolean {
  const htmlLang = (doc.documentElement.getAttribute('lang') ?? '')
    .trim()
    .toLowerCase();
  if (!htmlLang) return false;

  const target = targetLang.trim().toLowerCase();
  if (target.includes('中文') || target.includes('chinese') || target.startsWith('zh')) {
    return !htmlLang.startsWith('zh');
  }
  if (target.includes('英') || target.includes('english') || target === 'en') {
    return !htmlLang.startsWith('en');
  }
  if (target.includes('日') || target.includes('japanese') || target === 'ja') {
    return !htmlLang.startsWith('ja');
  }
  if (target.includes('韩') || target.includes('韓') || target.includes('korean') || target === 'ko') {
    return !htmlLang.startsWith('ko');
  }
  return true;
}
