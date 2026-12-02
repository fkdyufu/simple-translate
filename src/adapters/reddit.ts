import type { SiteAdapter } from '@/core/types';

/**
 * Reddit 专属适配器（兼容新版 shreddit 与 old.reddit.com）
 * 解决痛点：
 * 1. 精准提取帖子标题、帖子正文与评论正文，避开投票数、按钮栏和作者标签；
 * 2. 通过 extraCss 解除卡片标题的 line-clamp / overflow 截断，防止双语译文被裁切。
 */
export const redditAdapter: SiteAdapter = {
  id: 'reddit',
  name: 'Reddit',
  description: '精准提取帖子与评论区内容，并解除标题行数截断限制',
  matchHint: '*.reddit.com',
  matches: (url) =>
    url.hostname === 'reddit.com' || url.hostname.endsWith('.reddit.com'),
  rule: {
    selectors: [
      'h1[slot="title"]',
      'a[slot="title"]',
      '[slot="text-body"]',
      '[slot="comment"]',
      '.title a.title',
      '.usertext-body .md',
    ],
    excludeSelectors: [
      'shreddit-comment-action-row',
      '.tagline',
      '.flat-list',
      '.domain',
      'pre',
      'code',
    ],
    splitBr: false,
    insertMode: 'append',
    extraCss: `
      a[slot="title"],
      h1[slot="title"] {
        display: block !important;
        overflow: visible !important;
        max-height: none !important;
        -webkit-line-clamp: unset !important;
      }
      [slot="comment"] .tp-trans {
        margin-top: 0.3em;
      }
    `,
    contextHint:
      'Reddit 社区讨论帖子与评论，译文保持自然流畅的社区口语风格，保留专有名词与梗的语境。',
  },
};
