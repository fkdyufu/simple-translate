export const IGNORED_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'SVG',
  'MATH',
  'CANVAS',
  'VIDEO',
  'AUDIO',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'PRE',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'OPTION',
  'HEAD',
  'META',
  'LINK',
  'TITLE',
]);

export const INLINE_CODE_TAGS = new Set(['CODE', 'KBD', 'SAMP', 'VAR']);

export const IGNORED_SELECTORS = [
  '[data-tp-injected]',
  '[data-tp-injected-ui]',
  '[translate="no"]',
  '.notranslate',
  '[contenteditable="true"]',
  '[aria-hidden="true"]',
  '.katex',
  '.MathJax',
  '.mjx-container',
  'pre',
];

export const IGNORED_SELECTOR_STRING = IGNORED_SELECTORS.join(',');

export interface TextExtractOptions {
  preserveInlineCode: boolean;
}

export interface TextFilterOptions {
  targetLang: string;
  skipTargetLang: boolean;
}

export function isIgnoredNode(node: Node): boolean {
  if (node.nodeType !== Node.ELEMENT_NODE) return false;
  const el = node as HTMLElement;
  if (IGNORED_TAGS.has(el.tagName)) return true;
  if (el.hasAttribute('data-tp-injected') || el.hasAttribute('data-tp-injected-ui')) {
    return true;
  }
  if (el.getAttribute('translate') === 'no') return true;
  if (el.classList?.contains('notranslate')) return true;
  if (el.classList?.contains('katex') || el.classList?.contains('MathJax')) {
    return true;
  }
  if (el.getAttribute('aria-hidden') === 'true') return true;
  return false;
}

/**
 * 提取元素内可读文本，跳过注入译文与忽略节点，将行内 <code> 自动以反引号包裹，
 * 并精准保留原文的视觉换行（<br> 及 white-space: pre-wrap / pre-line 中的 \n 与空行 \n\n）。
 */
export function extractElementText(
  el: Element,
  options: TextExtractOptions,
): string {
  const preservesNewlines = elementPreservesNewlines(el);
  return normalizeExtractedText(
    extractFromNodes(Array.from(el.childNodes), options, preservesNewlines),
  );
}

export function extractNodesText(
  nodes: Node[],
  options: TextExtractOptions,
): string {
  const firstParent = nodes[0]?.parentElement ?? null;
  const preservesNewlines = firstParent
    ? elementPreservesNewlines(firstParent)
    : false;
  return normalizeExtractedText(
    extractFromNodes(nodes, options, preservesNewlines),
  );
}

function extractFromNodes(
  nodes: Node[],
  options: TextExtractOptions,
  preservesNewlines: boolean,
): string {
  let out = '';
  for (const node of nodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      const raw = node.nodeValue ?? '';
      out += preservesNewlines
        ? raw.replace(/\r\n?/g, '\n')
        : raw.replace(/[\r\n]+/g, ' ');
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const el = node as HTMLElement;
    if (isIgnoredNode(el)) continue;

    if (el.tagName === 'BR') {
      out += '\n';
      continue;
    }

    if (options.preserveInlineCode && INLINE_CODE_TAGS.has(el.tagName)) {
      const codeText = (el.textContent ?? '').trim().replace(/\s+/g, ' ');
      if (codeText) {
        const wrapped =
          codeText.startsWith('`') && codeText.endsWith('`')
            ? codeText
            : `\`${codeText}\``;
        out += ` ${wrapped} `;
      }
      continue;
    }

    const childPreserves = preservesNewlines || elementPreservesNewlines(el);
    out += extractFromNodes(Array.from(el.childNodes), options, childPreserves);
  }
  return out;
}

function elementPreservesNewlines(el: Element): boolean {
  const cls = typeof el.className === 'string' ? el.className : '';
  if (/pre-wrap|pre-line|break-spaces|whitespace-pre/i.test(cls)) {
    return true;
  }
  if (el instanceof HTMLElement) {
    const inlineWs = el.style?.whiteSpace;
    if (
      inlineWs === 'pre' ||
      inlineWs === 'pre-wrap' ||
      inlineWs === 'pre-line' ||
      inlineWs === 'break-spaces'
    ) {
      return true;
    }
  }
  try {
    const view = el.ownerDocument?.defaultView;
    if (view) {
      const ws = view.getComputedStyle(el).whiteSpace;
      if (
        ws === 'pre' ||
        ws === 'pre-wrap' ||
        ws === 'pre-line' ||
        ws === 'break-spaces'
      ) {
        return true;
      }
    }
  } catch {
    // Ignore in detached/non-layout environments
  }
  return false;
}

/**
 * 规范化提取文本：折叠行内多余水平空格，完整保留视觉换行（\n）与段落空行（\n\n）。
 */
export function normalizeExtractedText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v\u00A0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizeWhitespace(text: string): string {
  return text.replace(/[\u00A0\s]+/g, ' ').trim();
}

const PURE_URL_REGEX = /^(https?:\/\/|www\.)\S+$/i;
const PURE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PURE_HANDLE_REGEX = /^[@#][\w.-]+$/;
const PURE_VERSION_OR_NUM_REGEX =
  /^[+\-$€£¥%#vV]?\d[\d.,:\-/年月日时分秒%kKmMbBgGtT]*$/;

/**
 * 判断一段提取出的文本是否值得送交大模型翻译。
 */
export function shouldTranslateText(
  rawText: string,
  options: TextFilterOptions,
): boolean {
  const text = rawText.trim();
  if (text.length < 2) return false;

  // Strip backtick-wrapped inline code before judging prose content
  const withoutCode = text.replace(/`[^`]+`/g, '').trim();
  if (withoutCode.length < 2) return false;

  if (
    PURE_URL_REGEX.test(withoutCode) ||
    PURE_EMAIL_REGEX.test(withoutCode) ||
    PURE_HANDLE_REGEX.test(withoutCode) ||
    PURE_VERSION_OR_NUM_REGEX.test(withoutCode)
  ) {
    return false;
  }

  // Must contain at least two letter-like characters (Latin, CJK, Cyrillic, Greek, Arabic, Kana, Hangul)
  const letters = withoutCode.match(/[\p{L}]/gu);
  if (!letters || letters.length < 2) return false;

  if (options.skipTargetLang && isAlreadyTargetLanguage(withoutCode, options.targetLang)) {
    return false;
  }

  return true;
}

export function isAlreadyTargetLanguage(text: string, targetLang: string): boolean {
  const lang = targetLang.trim().toLowerCase();
  const letters = text.match(/[\p{L}]/gu);
  if (!letters || letters.length === 0) return false;

  // Simplified / Traditional Chinese
  if (
    lang.includes('中文') ||
    lang.includes('汉语') ||
    lang.includes('chinese') ||
    lang === 'zh' ||
    lang.startsWith('zh-')
  ) {
    const cjk = text.match(/[\u4E00-\u9FFF\u3400-\u4DBF]/g)?.length ?? 0;
    const kana = text.match(/[\u3040-\u30FF]/g)?.length ?? 0;
    // Exclude Japanese text which also contains kanji + kana
    if (kana >= 2 && kana / Math.max(1, cjk + kana) > 0.12) {
      return false;
    }
    const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
    const ratio = cjk / letters.length;
    return cjk >= 2 && (ratio >= 0.4 || (cjk >= 6 && cjk * 2.5 >= latin));
  }

  // Japanese
  if (lang.includes('日') || lang.includes('japanese') || lang === 'ja') {
    const jp = text.match(/[\u3040-\u30FF]/g)?.length ?? 0;
    return jp >= 2 && jp / letters.length >= 0.25;
  }

  // Korean
  if (lang.includes('韩') || lang.includes('韓') || lang.includes('korean') || lang === 'ko') {
    const ko = text.match(/[\uAC00-\uD7AF]/g)?.length ?? 0;
    return ko >= 2 && ko / letters.length >= 0.4;
  }

  // English
  if (lang.includes('英') || lang.includes('english') || lang === 'en') {
    const asciiLetters = text.match(/[A-Za-z]/g)?.length ?? 0;
    return asciiLetters / letters.length >= 0.9;
  }

  return false;
}
