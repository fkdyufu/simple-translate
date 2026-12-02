import type { SiteAdapter, TranslationUnit } from '@/core/types';
import { extractSafeLink, scanTranslationUnits } from '@/core/scanner';

/**
 * Hacker News 专属适配器（代码级定制样板）
 * 解决痛点：
 * 1. 帖子标题位于 <a> 内，直接 append 会破坏链接点击区，改用 after 挂载在 .titleline 之后；
 * 2. 评论区 .commtext 混排裸文本、<p> 与 <br>，启用 splitBr 精准分段；
 * 3. 自动排除站点域名后缀 .sitebit、回复按钮 .reply 与代码块。
 */
export const hackerNewsAdapter: SiteAdapter = {
  id: 'hacker-news',
  name: 'Hacker News',
  description: '精准优化帖子标题排版、评论区 <br>/混排段落与代码块保护',
  matchHint: 'news.ycombinator.com',
  matches: (url) => url.hostname === 'news.ycombinator.com',
  rule: {
    selectors: ['.titleline > a', '.commtext', '.toptext'],
    excludeSelectors: ['.sitebit', '.reply', '.subtext', 'pre', 'code'],
    splitBr: true,
    insertMode: 'append',
    extraCss: `
      .titleline { display: inline; }
      .tp-hn-title-trans {
        display: block !important;
        margin-top: 3px !important;
        margin-bottom: 2px !important;
        font-size: 13px !important;
        line-height: 1.45 !important;
      }
      .commtext .tp-trans {
        margin-top: 4px;
        margin-bottom: 6px;
      }
    `,
    contextHint:
      'Hacker News 科技、编程与创业社区讨论，请保留技术术语、产品名与常见英文缩写。',
  },
  extractUnits(root, doc, rule) {
    // Delegate scanning to the shared engine, then refine title links to mount cleanly outside <a>
    const nextIdBase = `hn-${Date.now()}`;
    let seq = 0;
    const scanned = new WeakSet<Element>();
    const rawUnits = scanTranslationUnits(root, {
      rule,
      targetLang: '简体中文',
      preserveInlineCode: true,
      skipTargetLang: false,
      nextId: () => `${nextIdBase}-${++seq}`,
      scannedElements: scanned,
    });

    return rawUnits
      .filter((unit) => {
        if (unit.element.matches('.titleline > a')) {
          const titleLine = unit.element.closest('.titleline');
          if (titleLine?.nextElementSibling?.hasAttribute('data-tp-injected')) {
            return false;
          }
        }
        return true;
      })
      .map((unit): TranslationUnit => {
      if (unit.element.matches('.titleline > a')) {
        const anchorEl = unit.element as HTMLAnchorElement;
        const titleLine = unit.element.closest('.titleline') as HTMLElement | null;
        return {
          ...unit,
          element: titleLine ?? unit.element,
          insertMode: 'after',
          link: extractSafeLink(anchorEl),
          customMount: (u, el) => {
            el.classList.add('tp-hn-title-trans');
            const anchor = u.element;
            if (anchor.parentNode) {
              anchor.parentNode.insertBefore(el, anchor.nextSibling);
            } else {
              doc.body.appendChild(el);
            }
          },
        };
      }
      return unit;
    });
  },
};
