import type { SiteAdapter } from '@/core/types';

/**
 * GitHub 专属适配器
 * 解决痛点：
 * 仅翻译 README / Issue / PR / Discussion 正文与标题，彻底避免侧边栏、文件树、
 * 用户名、标签、Commit Hash 和代码块被误翻污染界面。
 */
export const githubAdapter: SiteAdapter = {
  id: 'github',
  name: 'GitHub',
  description: '仅翻译仓库 About 简介、README、Issue、PR、Discussion 正文与标题，保护代码树与导航 UI',
  matchHint: 'github.com',
  matches: (url) => url.hostname === 'github.com',
  rule: {
    selectors: [
      '[class*="sidebarSection__"] p[class*="description__"]',
      '.BorderGrid-cell p.f4',
      '.f4.my-3',
      '.pinned-item-desc',
      '[itemprop="description"]',
      '.markdown-body',
      '.comment-body',
      '.js-issue-title',
      '.markdown-title',
      '[data-testid="issue-title"]',
      '[data-testid="issue-body"]',
      '.discussion-title',
      '.release-header h1',
    ],
    excludeSelectors: [
      'pre',
      '.highlight',
      '.blob-code',
      '.blob-wrapper',
      '.author',
      '.Label',
      '.commit-tease',
      '.js-navigation-item',
      '.file-header',
      'a.user-mention',
      'a.issue-link',
    ],
    splitBr: false,
    insertMode: 'append',
    extraCss: `
      .js-issue-title .tp-trans,
      [data-testid="issue-title"] .tp-trans {
        font-size: 0.72em;
        font-weight: 400;
        margin-top: 6px;
      }
      .markdown-body .tp-trans {
        margin-top: 0.35em;
      }
      [class*="sidebarSection__"] p[class*="description__"] .tp-trans,
      .BorderGrid-cell p.f4 .tp-trans {
        margin-top: 6px;
        font-size: 0.94em;
        line-height: 1.55;
      }
    `,
    contextHint:
      'GitHub 开源项目文档、Issue 与代码讨论，严格保留代码标识符、CLI 命令、路径与 API 名称。',
  },
};
