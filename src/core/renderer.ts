import type {
  DisplayMode,
  DisplayStyle,
  LinkTargetInfo,
  TranslationUnit,
} from './types';

const GLOBAL_STYLE_ID = 'tp-global-style';
const SITE_STYLE_ID = 'tp-site-style';

/**
 * 无损双语 / 仅译文 DOM 渲染器：
 * - 绝不删改宿主页面原有文本节点与子元素（React/Vue Hydration 100% 安全）；
 * - 支持「双语对照 (bilingual)」与「仅显示译文 (translatedOnly)」0ms 瞬时切换；
 * - 在「仅显示译文」模式下，自动读取宿主元素原有字号/行高/字重并保留列表序号与标题链接点击能力；
 * - 卸载时 100% 清理所有注入节点、临时属性与站点样式。
 */
export class BilingualRenderer {
  private readonly mountedNodes = new Map<string, HTMLElement>();
  private readonly units = new Map<string, TranslationUnit>();
  private readonly hostElements = new Set<HTMLElement>();
  private readonly styledLiElements = new Set<HTMLElement>();
  private onRetry?: (unit: TranslationUnit) => void;

  constructor(private readonly doc: Document) {}

  setRetryHandler(handler: (unit: TranslationUnit) => void): void {
    this.onRetry = handler;
  }

  setDisplayMode(mode: DisplayMode): void {
    const root = this.doc.documentElement;
    if (!root) return;
    if (mode === 'translatedOnly') {
      root.classList.add('tp-mode-only');
      root.classList.remove('tp-mode-bilingual');
    } else {
      root.classList.add('tp-mode-bilingual');
      root.classList.remove('tp-mode-only');
    }
  }

  applyDisplayStyle(display: DisplayStyle, effectiveMode?: DisplayMode): void {
    let styleEl = this.doc.getElementById(GLOBAL_STYLE_ID) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = this.doc.createElement('style');
      styleEl.id = GLOBAL_STYLE_ID;
      (this.doc.head || this.doc.documentElement).appendChild(styleEl);
    }

    styleEl.textContent = buildGlobalStylesheet(display);
    this.setDisplayMode(effectiveMode ?? display.mode);
  }

  applySiteExtraCss(extraCss: string): void {
    const existing = this.doc.getElementById(SITE_STYLE_ID);
    const trimmed = extraCss.trim();
    if (!trimmed) {
      existing?.remove();
      return;
    }

    const styleEl =
      (existing as HTMLStyleElement | null) ?? this.doc.createElement('style');
    styleEl.id = SITE_STYLE_ID;
    styleEl.textContent = trimmed;
    if (!existing) {
      (this.doc.head || this.doc.documentElement).appendChild(styleEl);
    }
  }

  mountPending(unit: TranslationUnit, theme: DisplayStyle['theme']): HTMLElement {
    const existing = this.mountedNodes.get(unit.id);
    if (existing) {
      existing.classList.remove('tp-error', 'tp-done');
      existing.classList.add('tp-loading');
      existing.textContent = '';
      return existing;
    }

    const el = this.doc.createElement('span');
    el.className = `tp-trans tp-theme-${theme} tp-loading notranslate`;
    el.setAttribute('data-tp-injected', '1');
    el.setAttribute('data-tp-id', unit.id);
    el.setAttribute('translate', 'no');

    // Capture natural host typography BEFORE data-tp-host attributes could zero font-size
    this.captureHostTypography(unit.element, el);

    const isExternalMount = Boolean(unit.customMount) || unit.insertMode === 'after';
    if (unit.mountAfterNode) {
      unit.element.setAttribute('data-tp-host', 'split');
    } else if (isExternalMount) {
      unit.element.setAttribute('data-tp-source-after', '1');
    } else {
      unit.element.setAttribute('data-tp-host', 'block');
    }
    this.hostElements.add(unit.element);

    this.units.set(unit.id, unit);
    this.mountedNodes.set(unit.id, el);

    if (unit.customMount) {
      unit.customMount(unit, el);
    } else if (unit.mountAfterNode && unit.mountAfterNode.parentNode) {
      const parent = unit.mountAfterNode.parentNode;
      parent.insertBefore(el, unit.mountAfterNode.nextSibling);
    } else if (unit.insertMode === 'after' && unit.element.parentNode) {
      unit.element.parentNode.insertBefore(el, unit.element.nextSibling);
    } else {
      unit.element.appendChild(el);
    }

    return el;
  }

  updateStreaming(unitId: string, text: string): void {
    const el = this.mountedNodes.get(unitId);
    const unit = this.units.get(unitId);
    if (!el || !unit) return;
    el.classList.remove('tp-error');
    el.classList.add('tp-loading');
    if (text.trim()) {
      unit.element.setAttribute('data-tp-ready', '1');
    }
    renderFormattedText(this.doc, el, text, unit.link);
  }

  markDone(unitId: string, text: string): void {
    const el = this.mountedNodes.get(unitId);
    const unit = this.units.get(unitId);
    if (!el || !unit) return;
    el.classList.remove('tp-loading', 'tp-error');
    el.classList.add('tp-done');
    if (text.trim()) {
      unit.element.setAttribute('data-tp-ready', '1');
    }
    renderFormattedText(this.doc, el, text, unit.link);
  }

  markError(unitId: string, errorMessage: string): void {
    const el = this.mountedNodes.get(unitId);
    const unit = this.units.get(unitId);
    if (!el) return;
    unit?.element.removeAttribute('data-tp-ready');
    el.classList.remove('tp-loading', 'tp-done');
    el.classList.add('tp-error');
    el.textContent = '';

    const msg = this.doc.createElement('span');
    msg.className = 'tp-error-text';
    msg.textContent = `翻译失败：${errorMessage}`;
    el.appendChild(msg);

    const retryBtn = this.doc.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'tp-retry-btn';
    retryBtn.textContent = '重试';
    retryBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const targetUnit = this.units.get(unitId);
      if (targetUnit && this.onRetry) {
        this.onRetry(targetUnit);
      }
    });
    el.appendChild(retryBtn);
  }

  updateThemeClass(theme: DisplayStyle['theme']): void {
    for (const el of this.mountedNodes.values()) {
      el.classList.remove(
        'tp-theme-subtle',
        'tp-theme-quote',
        'tp-theme-underline',
        'tp-theme-accent',
      );
      el.classList.add(`tp-theme-${theme}`);
    }
  }

  clearAll(): void {
    this.doc.documentElement?.classList.remove('tp-mode-only', 'tp-mode-bilingual');

    for (const el of this.mountedNodes.values()) {
      el.remove();
    }
    this.mountedNodes.clear();
    this.units.clear();

    for (const host of this.hostElements) {
      host.removeAttribute('data-tp-host');
      host.removeAttribute('data-tp-source-after');
      host.removeAttribute('data-tp-ready');
    }
    this.hostElements.clear();

    for (const li of this.styledLiElements) {
      li.style.removeProperty('--tp-li-fs');
      li.style.removeProperty('--tp-li-lh');
      if (li.getAttribute('style') === '') {
        li.removeAttribute('style');
      }
    }
    this.styledLiElements.clear();

    this.doc.querySelectorAll('[data-tp-injected]').forEach((node) => node.remove());
    this.doc
      .querySelectorAll('[data-tp-host],[data-tp-source-after],[data-tp-ready]')
      .forEach((node) => {
        node.removeAttribute('data-tp-host');
        node.removeAttribute('data-tp-source-after');
        node.removeAttribute('data-tp-ready');
      });
    this.doc.getElementById(SITE_STYLE_ID)?.remove();
  }

  private captureHostTypography(hostEl: HTMLElement, transEl: HTMLElement): void {
    try {
      const view = this.doc.defaultView;
      if (!view) return;
      const computed = view.getComputedStyle(hostEl);
      const fs = computed.fontSize;
      const lh = computed.lineHeight;
      const fw = computed.fontWeight;

      const isListItemLike =
        hostEl.tagName === 'LI' || hostEl.tagName === 'SUMMARY';

      if (fs && parseFloat(fs) > 0) {
        transEl.style.setProperty('--tp-host-fs', fs);
        if (isListItemLike && !hostEl.style.getPropertyValue('--tp-li-fs')) {
          hostEl.style.setProperty('--tp-li-fs', fs);
          this.styledLiElements.add(hostEl);
        }
      }
      if (lh && lh !== 'normal' && parseFloat(lh) > 0) {
        transEl.style.setProperty('--tp-host-lh', lh);
        if (isListItemLike && !hostEl.style.getPropertyValue('--tp-li-lh')) {
          hostEl.style.setProperty('--tp-li-lh', lh);
          this.styledLiElements.add(hostEl);
        }
      }
      if (fw) {
        transEl.style.setProperty('--tp-host-fw', fw);
      }
    } catch {
      // Ignore in non-layout test environments
    }
  }
}

/**
 * 将译文中的反引号行内代码 (`code`) 安全地渲染为 <code class="tp-inline-code">；
 * 若存在源链接信息（如标题超链接），包裹为可点击的 <a class="tp-trans-link">。
 */
export function renderFormattedText(
  doc: Document,
  container: HTMLElement,
  text: string,
  link?: LinkTargetInfo,
): void {
  container.textContent = '';

  let targetParent: HTMLElement = container;
  if (link?.href) {
    const a = doc.createElement('a');
    a.className = 'tp-trans-link';
    a.href = link.href;
    if (link.target) a.target = link.target;
    if (link.rel) a.rel = link.rel;
    container.appendChild(a);
    targetParent = a;
  }

  const regex = /`([^`\n]+)`/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      targetParent.appendChild(doc.createTextNode(text.slice(lastIndex, match.index)));
    }
    const code = doc.createElement('code');
    code.className = 'tp-inline-code';
    code.textContent = match[1] ?? '';
    targetParent.appendChild(code);
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    targetParent.appendChild(doc.createTextNode(text.slice(lastIndex)));
  }
}

function buildGlobalStylesheet(display: DisplayStyle): string {
  return `
:root {
  --tp-font-scale: ${display.fontScale};
  --tp-opacity: ${display.opacity};
  --tp-margin-top: ${display.marginTop}em;
}

.tp-trans {
  display: block;
  margin-top: var(--tp-margin-top);
  margin-bottom: 0.25em;
  font-size: calc(1em * var(--tp-font-scale));
  line-height: 1.65;
  font-weight: 400;
  font-style: normal;
  text-decoration: none;
  opacity: var(--tp-opacity);
  color: inherit;
  word-break: break-word;
  white-space: pre-wrap !important;
  box-sizing: border-box;
}

.tp-trans-link {
  color: inherit;
  text-decoration: none;
  white-space: pre-wrap !important;
  cursor: pointer;
}

.tp-trans-link:hover {
  text-decoration: underline;
}

.tp-trans.tp-theme-subtle {
  opacity: calc(var(--tp-opacity) * 0.92);
}

.tp-trans.tp-theme-quote {
  padding-left: 0.65em;
  border-left: 2px solid color-mix(in srgb, currentColor 32%, transparent);
}

.tp-trans.tp-theme-underline {
  padding-bottom: 0.2em;
  border-bottom: 1px dashed color-mix(in srgb, currentColor 28%, transparent);
}

.tp-trans.tp-theme-accent {
  padding: 0.35em 0.6em;
  border-radius: 6px;
  background: color-mix(in srgb, currentColor 6%, transparent);
}

/* ====== 双语模式下解除被翻译叶子标题/行内块的行数截断 ====== */
:is(span, a, h1, h2, h3, h4, p)[data-tp-host="block"][data-tp-ready="1"] {
  max-height: none !important;
  overflow: visible !important;
  -webkit-line-clamp: unset !important;
}

/* ====== 仅显示译文模式 (translatedOnly) 无损隐藏原文 ====== */
html.tp-mode-only [data-tp-source-after="1"][data-tp-ready="1"] {
  display: none !important;
}

html.tp-mode-only [data-tp-host][data-tp-ready="1"] {
  font-size: 0 !important;
  line-height: 0 !important;
  white-space: normal !important;
}

html.tp-mode-only :is(li, summary)[data-tp-host][data-tp-ready="1"]::marker {
  font-size: var(--tp-li-fs, 1rem) !important;
  line-height: var(--tp-li-lh, 1.6) !important;
}

html.tp-mode-only [data-tp-host="block"][data-tp-ready="1"] > :not([data-tp-injected]):not(input[type="checkbox"]) {
  display: none !important;
}

html.tp-mode-only [data-tp-host="split"][data-tp-ready="1"] > :not([data-tp-injected]):not([data-tp-host]):not(input[type="checkbox"]) {
  display: none !important;
}

html.tp-mode-only :is(li, summary, span)[data-tp-host="block"][data-tp-ready="1"] > .tp-trans,
html.tp-mode-only :is(li, summary)[data-tp-host="split"][data-tp-ready="1"] > .tp-trans:first-of-type {
  display: inline !important;
}

html.tp-mode-only .tp-trans {
  font-size: var(--tp-host-fs, 1rem) !important;
  line-height: var(--tp-host-lh, 1.65) !important;
  font-weight: var(--tp-host-fw, inherit) !important;
  opacity: 1 !important;
  margin-top: 0 !important;
  margin-bottom: 0 !important;
  padding: 0 !important;
  border: none !important;
  background: transparent !important;
}

html.tp-mode-only [data-tp-host="split"][data-tp-ready="1"] > .tp-trans {
  margin-bottom: 0.55em !important;
}

html.tp-mode-only [data-tp-host="split"][data-tp-ready="1"] > .tp-trans:last-child {
  margin-bottom: 0 !important;
}

.tp-trans.tp-loading:empty::after {
  content: '';
  display: inline-block;
  width: 0.55em;
  height: 0.55em;
  border-radius: 999px;
  background: currentColor;
  opacity: 0.45;
  animation: tp-pulse 1.1s ease-in-out infinite;
}

.tp-trans.tp-loading:not(:empty)::after {
  content: '▍';
  margin-left: 2px;
  opacity: 0.45;
  animation: tp-pulse 0.9s steps(2, start) infinite;
}

@keyframes tp-pulse {
  0%, 100% { opacity: 0.2; }
  50% { opacity: 0.75; }
}

.tp-inline-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.88em;
  padding: 0.08em 0.32em;
  border-radius: 4px;
  background: color-mix(in srgb, currentColor 9%, transparent);
}

.tp-trans.tp-error {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px !important;
  line-height: 1.4 !important;
  padding: 3px 8px !important;
  margin-top: 4px !important;
  border-radius: 5px;
  border: 1px solid rgba(239, 68, 68, 0.4) !important;
  background: rgba(239, 68, 68, 0.08) !important;
  color: #ef4444;
  opacity: 0.95 !important;
}

.tp-retry-btn {
  all: unset;
  cursor: pointer;
  padding: 1px 6px;
  border-radius: 4px;
  font-weight: 600;
  background: rgba(239, 68, 68, 0.16);
  color: inherit;
}

.tp-retry-btn:hover {
  background: rgba(239, 68, 68, 0.28);
}

${display.customCss || ''}
`.trim();
}
