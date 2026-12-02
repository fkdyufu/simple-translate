import type { SiteAdapter } from '@/core/types';

/**
 * YouTube 网页专属适配器（负责视频标题、简介、评论区与楼中楼回复、社区帖子及推荐卡片标题）
 * 注：视频画面内的双语字幕由独立的 YouTubeSubtitleController 处理，此处严格排除 #movie_player。
 *
 * 解决痛点：
 * 1. 精准命中新版 ytd-comment-view-model 与旧版 ytd-comment-renderer 评论/回复正文 (#content-text)；
 * 2. 解除 ytd-expander 4 行截断 (-webkit-line-clamp) 与卡片标题高度限制，防止双语译文被隐藏；
 * 3. 彻底避开播放器内部控件/原生 CC 字幕、用户名、时间戳、点赞按钮栏与侧边导航噪点。
 */
export const youtubeAdapter: SiteAdapter = {
  id: 'youtube',
  name: 'YouTube',
  description: '精准翻译视频标题、简介、评论区与回复，保护播放器控件并解除评论行数截断',
  matchHint: '*.youtube.com',
  matches: (url) =>
    url.hostname === 'youtube.com' || url.hostname.endsWith('.youtube.com'),
  rule: {
    selectors: [
      'ytd-watch-metadata #title h1 yt-formatted-string',
      'ytd-video-primary-info-renderer h1.title yt-formatted-string',
      'ytd-text-inline-expander #attributed-snippet-text',
      'ytd-text-inline-expander #expanded yt-attributed-string',
      'ytd-text-inline-expander #plain-snippet-text',
      'ytd-expander #description yt-formatted-string',
      'ytd-comment-view-model #content-text',
      'ytd-comment-renderer #content-text',
      'ytd-backstage-post-renderer #content-text',
      '#video-title',
      'yt-lockup-metadata-view-model h3 a',
      '.metadata-snippet-text',
      '.metadata-snippet-text-navigation',
    ],
    excludeSelectors: [
      '#movie_player',
      '.html5-video-player',
      'ytd-masthead',
      'tp-yt-app-drawer',
      'ytd-mini-guide-renderer',
      'ytd-comment-simplebox-renderer',
      '#author-text',
      'ytd-author-comment-badge-renderer',
      '#published-time-text',
      'ytd-comment-action-buttons-renderer',
      'ytd-menu-renderer',
      'pre',
      'code',
    ],
    splitBr: false,
    insertMode: 'append',
    extraCss: `
      ytd-expander #content:has([data-tp-injected]),
      ytd-comment-view-model #content-text[data-tp-host],
      ytd-comment-renderer #content-text[data-tp-host],
      ytd-backstage-post-renderer #content-text[data-tp-host],
      ytd-text-inline-expander:has([data-tp-injected]),
      #attributed-snippet-text[data-tp-host],
      #plain-snippet-text[data-tp-host],
      ytd-watch-metadata #title h1:has([data-tp-injected]),
      ytd-watch-metadata #title h1 yt-formatted-string[data-tp-host],
      #video-title[data-tp-host],
      a#video-title-link:has([data-tp-injected]),
      yt-lockup-metadata-view-model h3:has([data-tp-injected]),
      yt-lockup-metadata-view-model h3 a[data-tp-host] {
        display: block !important;
        max-height: none !important;
        overflow: visible !important;
        -webkit-line-clamp: unset !important;
      }

      ytd-watch-metadata #title h1 yt-formatted-string .tp-trans {
        font-size: 0.78em;
        font-weight: 500;
        line-height: 1.45;
        margin-top: 4px;
      }

      #video-title .tp-trans,
      yt-lockup-metadata-view-model h3 a .tp-trans {
        font-size: 0.9em;
        font-weight: 400;
        line-height: 1.4;
        margin-top: 3px;
      }

      #content-text .tp-trans {
        margin-top: 5px;
        line-height: 1.6;
      }
    `,
    contextHint:
      'YouTube 视频标题、简介与评论区互动讨论，译文保持自然口语化，保留常见网络用语、人名、频道名与时间轴引用。',
  },
};
