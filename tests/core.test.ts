import { describe, expect, it } from 'vitest';
import { resolveSiteConfig } from '@/adapters';
import { hackerNewsAdapter } from '@/adapters/hacker-news';
import { ViewportBatcher } from '@/core/batcher';
import { TranslationCache } from '@/core/cache';
import { EdgeCapsule } from '@/core/capsule';
import { detectForeignContentOnPage } from '@/core/lang-detect';
import {
  IndexedBatchStreamParser,
  ThinkTagStripper,
  buildSystemPrompt,
  fetchAvailableModels,
  normalizeChatCompletionsUrl,
  normalizeModelsUrl,
} from '@/core/llm-client';
import {
  ORIGIN_RULE_ID_BASE,
  OriginRuleManager,
  extractApiOrigins,
  type DnrModifyHeaderRule,
} from '@/core/origin-rules';
import { BilingualRenderer, renderFormattedText } from '@/core/renderer';
import { scanTranslationUnits } from '@/core/scanner';
import {
  DEFAULT_DISPLAY_STYLE,
  DEFAULT_SETTINGS,
  getSettings,
  isExtensionContextValid,
  saveSettings,
} from '@/core/storage';
import {
  extractElementText,
  shouldTranslateText,
} from '@/core/text-filter';
import type { ResolvedSiteRule } from '@/core/types';
import { matchUrlPattern } from '@/core/url-match';

describe('LLM client helpers & streaming parser', () => {
  it('normalizes common OpenAI-compatible Base URLs', () => {
    expect(normalizeChatCompletionsUrl('https://api.deepseek.com')).toBe(
      'https://api.deepseek.com/v1/chat/completions',
    );
    expect(normalizeChatCompletionsUrl('https://api.deepseek.com/v1/')).toBe(
      'https://api.deepseek.com/v1/chat/completions',
    );
    expect(
      normalizeChatCompletionsUrl(
        'https://generativelanguage.googleapis.com/v1beta/openai',
      ),
    ).toBe(
      'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    );
    expect(
      normalizeChatCompletionsUrl('https://openrouter.ai/api/v1/chat/completions'),
    ).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(normalizeChatCompletionsUrl('http://localhost:11434/v1')).toBe(
      'http://localhost:11434/v1/chat/completions',
    );
  });

  it('normalizes /models URLs and filters chat models cleanly', async () => {
    expect(normalizeModelsUrl('https://api.deepseek.com')).toBe(
      'https://api.deepseek.com/v1/models',
    );
    expect(
      normalizeModelsUrl('https://api.openai.com/v1/chat/completions'),
    ).toBe('https://api.openai.com/v1/models');
    expect(
      normalizeModelsUrl(
        'https://generativelanguage.googleapis.com/v1beta/openai/',
      ),
    ).toBe('https://generativelanguage.googleapis.com/v1beta/openai/models');

    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          data: [
            { id: 'models/gemini-2.5-pro' },
            { id: 'models/gemini-2.5-flash' },
            { id: 'models/text-embedding-004' },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )) as typeof fetch;

    try {
      const models = await fetchAvailableModels(
        'https://generativelanguage.googleapis.com/v1beta/openai',
        'test-key',
      );
      expect(models).toEqual(['gemini-2.5-flash', 'gemini-2.5-pro']);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('strips <think> reasoning tags even when split across chunks', () => {
    const stripper = new ThinkTagStripper();
    const out =
      stripper.feed('<thi') +
      stripper.feed('nk>internal chain of thought</th') +
      stripper.feed('ink>\n最终译文内容') +
      stripper.flush();
    expect(out.trim()).toBe('最终译文内容');
  });

  it('streams [[N]] batch items incrementally without flashing partial markers', () => {
    const deltas: Array<[number, string]> = [];
    const completes: Array<[number, string]> = [];
    const parser = new IndexedBatchStreamParser(
      (idx, text) => deltas.push([idx, text]),
      (idx, text) => completes.push([idx, text]),
    );

    const chunks = [
      '<think>reasoning</think>[[1',
      ']]\n第一段',
      '译文。\n[[2',
      ']] 第二段译文',
      '\n包含换行。\n[[3]]\n第三段',
    ];
    for (const c of chunks) {
      parser.feed(c);
    }
    const finalMap = parser.finish();

    expect(finalMap.get(1)).toBe('第一段译文。');
    expect(finalMap.get(2)).toBe('第二段译文\n包含换行。');
    expect(finalMap.get(3)).toBe('第三段');
    expect(completes).toEqual([
      [1, '第一段译文。'],
      [2, '第二段译文\n包含换行。'],
      [3, '第三段'],
    ]);
    // Ensure no emitted delta leaked a broken marker bracket
    for (const [, text] of deltas) {
      expect(text).not.toContain('[[1');
      expect(text).not.toContain('[[2');
    }
  });
});

describe('URL matching & two-tier site rule resolution', () => {
  it('matches domains, subdomains, globs, and regexes', () => {
    const ghIssue = new URL('https://github.com/foo/bar/issues/42');
    expect(matchUrlPattern('github.com', ghIssue)).toBe(true);
    expect(matchUrlPattern('github.com/*/issues/*', ghIssue)).toBe(true);
    expect(matchUrlPattern('gitlab.com', ghIssue)).toBe(false);

    const reddit = new URL('https://old.reddit.com/r/programming/');
    expect(matchUrlPattern('*.reddit.com', reddit)).toBe(true);
    expect(matchUrlPattern('/^https:\\/\\/.*\\.reddit\\.com\\/r\\//', reddit)).toBe(
      true,
    );
  });

  it('merges built-in SiteAdapter with higher-priority user SiteRule', () => {
    const url = new URL('https://github.com/org/repo/issues/1');
    const merged = resolveSiteConfig(url, document, {
      ...DEFAULT_SETTINGS,
      siteRules: [
        {
          id: 'r1',
          name: 'My GitHub Override',
          match: 'github.com/*/issues/*',
          enabled: true,
          autoTranslate: true,
          selectors: ['.custom-body'],
          excludeSelectors: ['.my-ignore'],
          extraCss: '.custom-body { color: inherit; }',
          contextHint: 'Custom Rust repo context',
        },
      ],
    });

    expect(merged.adapter?.id).toBe('github');
    expect(merged.rule.adapterName).toBe('GitHub');
    expect(merged.rule.ruleName).toBe('My GitHub Override');
    expect(merged.rule.selectors).toEqual(['.custom-body']);
    expect(merged.rule.excludeSelectors).toContain('.my-ignore');
    expect(merged.rule.excludeSelectors).toContain('.blob-code');
    expect(merged.rule.extraCss).toContain('.custom-body');
    expect(merged.rule.contextHint).toBe('Custom Rust repo context');
    expect(merged.rule.autoTranslate).toBe(true);
  });
});

describe('Text filtering, DOM scanner & lossless renderer', () => {
  it('preserves inline <code> as backticks and filters target-language or non-prose text', () => {
    const p = document.createElement('p');
    p.innerHTML = 'Run <code>npm install</code> to setup the project.';
    expect(extractElementText(p, { preserveInlineCode: true })).toBe(
      'Run `npm install` to setup the project.',
    );

    expect(
      shouldTranslateText('Hello world from TypeScript.', {
        targetLang: '简体中文',
        skipTargetLang: true,
      }),
    ).toBe(true);

    expect(
      shouldTranslateText('这是一段已经是简体中文的段落。', {
        targetLang: '简体中文',
        skipTargetLang: true,
      }),
    ).toBe(false);

    expect(
      shouldTranslateText('https://example.com/docs', {
        targetLang: '简体中文',
        skipTargetLang: true,
      }),
    ).toBe(false);
  });

  it('scans generic leaf paragraphs while skipping <pre>, .notranslate, and <nav>', () => {
    document.body.innerHTML = `
      <nav><a href="/">Home</a></nav>
      <article>
        <h1>Minimal Bilingual Reader</h1>
        <p>First English paragraph with <code>const x = 1</code> inline.</p>
        <pre><code>function ignoredCode() { return 42; }</code></pre>
        <p class="notranslate">Explicitly ignored paragraph.</p>
      </article>
    `;

    const defaultRule: ResolvedSiteRule = {
      autoTranslate: false,
      selectors: [],
      excludeSelectors: [],
      splitBr: false,
      insertMode: 'append',
      extraCss: '',
    };

    let seq = 0;
    const units = scanTranslationUnits(document.body, {
      rule: defaultRule,
      targetLang: '简体中文',
      preserveInlineCode: true,
      skipTargetLang: true,
      nextId: () => `u-${++seq}`,
      scannedElements: new WeakSet(),
    });

    expect(units.map((u) => u.sourceText)).toEqual([
      'Minimal Bilingual Reader',
      'First English paragraph with `const x = 1` inline.',
    ]);
  });

  it('splits <br>-separated segments and restores original DOM losslessly on clearAll', () => {
    document.body.innerHTML = `
      <div class="commtext">
        First bare paragraph before break.<br><br>
        Second paragraph with <a href="#">a link</a>.
        <p>Nested third paragraph.</p>
      </div>
    `;
    const originalHtml = document.body.innerHTML;

    const rule: ResolvedSiteRule = {
      autoTranslate: false,
      selectors: ['.commtext'],
      excludeSelectors: [],
      splitBr: true,
      insertMode: 'append',
      extraCss: '.commtext { overflow: visible; }',
    };

    let seq = 0;
    const units = scanTranslationUnits(document.body, {
      rule,
      targetLang: '简体中文',
      preserveInlineCode: true,
      skipTargetLang: true,
      nextId: () => `u-${++seq}`,
      scannedElements: new WeakSet(),
    });

    expect(units).toHaveLength(3);
    expect(units.map((u) => u.sourceText)).toEqual([
      'First bare paragraph before break.',
      'Second paragraph with a link.',
      'Nested third paragraph.',
    ]);

    const renderer = new BilingualRenderer(document);
    renderer.applyDisplayStyle(DEFAULT_DISPLAY_STYLE);
    renderer.applySiteExtraCss(rule.extraCss);

    for (const u of units) {
      renderer.mountPending(u, 'quote');
      renderer.markDone(u.id, `译文: \`code\` ${u.id}`);
    }

    expect(document.querySelectorAll('[data-tp-injected]').length).toBe(3);
    expect(document.querySelectorAll('.tp-inline-code').length).toBe(3);
    expect(document.getElementById('tp-site-style')).not.toBeNull();

    renderer.clearAll();
    expect(document.querySelectorAll('[data-tp-injected]').length).toBe(0);
    expect(document.getElementById('tp-site-style')).toBeNull();
    expect(document.body.innerHTML).toBe(originalHtml);
  });

  it('handles Hacker News adapter titleline custom mounting cleanly', () => {
    document.body.innerHTML = `
      <table><tr><td class="title">
        <span class="titleline">
          <a href="https://example.com">Show HN: Ultra-minimal bilingual extension</a>
          <span class="sitebit"> (example.com)</span>
        </span>
      </td></tr></table>
    `;

    const match = resolveSiteConfig(
      new URL('https://news.ycombinator.com/'),
      document,
      DEFAULT_SETTINGS,
    );
    expect(match.adapter?.id).toBe('hacker-news');

    const units = hackerNewsAdapter.extractUnits!(document.body, document, match.rule);
    expect(units).toHaveLength(1);
    const titleUnit = units[0]!;
    expect(titleUnit.sourceText).toBe(
      'Show HN: Ultra-minimal bilingual extension',
    );

    const renderer = new BilingualRenderer(document);
    renderer.mountPending(titleUnit, 'quote');
    renderer.markDone(titleUnit.id, 'Show HN：极简双语扩展');

    // Translation should be mounted AFTER .titleline, not inside <a>
    const titleLink = document.querySelector('.titleline > a')!;
    expect(titleLink.querySelector('[data-tp-injected]')).toBeNull();
    const titleLine = document.querySelector('.titleline')!;
    expect(titleLine.nextElementSibling?.textContent).toBe(
      'Show HN：极简双语扩展',
    );
  });

  it('renders formatted backtick code without interpreting raw HTML tags', () => {
    const el = document.createElement('span');
    renderFormattedText(document, el, '尝试 `<img onerror=alert(1)>` 和 <b>安全文本</b>');
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('b')).toBeNull();
    expect(el.querySelector('code')?.textContent).toBe('<img onerror=alert(1)>');
  });

  it('evicts oldest entries in bounded LRU TranslationCache', () => {
    const cache = new TranslationCache(2);
    cache.set('k1', 'v1');
    cache.set('k2', 'v2');
    expect(cache.get('k1')).toBe('v1'); // refresh k1
    cache.set('k3', 'v3'); // should evict k2
    expect(cache.get('k2')).toBeUndefined();
    expect(cache.get('k1')).toBe('v1');
    expect(cache.get('k3')).toBe('v3');
  });
});

describe('Smart page language detection & EdgeCapsule', () => {
  it('hides on pure Chinese pages even when <html lang="en"> and English tech terms exist', () => {
    document.documentElement.setAttribute('lang', 'en');
    document.body.innerHTML = `
      <nav>Login · Docs · GitHub</nav>
      <article>
        <h1>深入理解 React 与 TypeScript 性能优化实践</h1>
        <p>在现代前端工程中，合理利用 <code>useMemo</code> 和虚拟列表可以显著降低重渲染开销。</p>
        <p>本文将结合实际业务场景，介绍如何一步步定位性能瓶颈并保持代码整洁可维护。</p>
      </article>
      <footer>Copyright © 2026 Example Corp. All Rights Reserved.</footer>
    `;

    const report = detectForeignContentOnPage(document, '简体中文');
    expect(report.ready).toBe(true);
    expect(report.hasForeignContent).toBe(false);
  });

  it('shows on mixed Chinese + English pages even when <html lang="zh-CN">', () => {
    document.documentElement.setAttribute('lang', 'zh-CN');
    document.body.innerHTML = `
      <main>
        <h1>社区热门讨论汇总</h1>
        <p>今天看到了几条很有意思的海外开发者讨论，搬运过来给大家参考：</p>
        <p>Building minimal browser extensions without heavy runtime bloat makes pages feel noticeably faster.</p>
        <p>Declarative CSS rules handle most sites, while custom adapters cover complex DOM structures.</p>
        <p>大家觉得这种双层设计思路怎么样？欢迎在评论区交流。</p>
      </main>
    `;

    const report = detectForeignContentOnPage(document, '简体中文');
    expect(report.ready).toBe(true);
    expect(report.foreignBlocks).toBeGreaterThanOrEqual(2);
    expect(report.hasForeignContent).toBe(true);
  });

  it('shows on table/span/link-heavy foreign pages like Hacker News', () => {
    document.documentElement.setAttribute('lang', 'en');
    document.body.innerHTML = `
      <table>
        <tr><td class="title"><span class="titleline"><a href="#">Show HN: Minimalist bilingual browser extension</a></span></td></tr>
        <tr><td class="title"><span class="titleline"><a href="#">Understanding modern WebAssembly memory models</a></span></td></tr>
      </table>
    `;

    const report = detectForeignContentOnPage(document, '简体中文');
    expect(report.hasForeignContent).toBe(true);
  });

  it('mounts isolated Shadow DOM capsule and survives BilingualRenderer.clearAll()', () => {
    document.body.innerHTML = '<p>English paragraph to translate cleanly.</p>';
    let toggled = 0;
    let hidden = 0;

    const capsule = new EdgeCapsule(document, {
      onToggle: () => {
        toggled++;
      },
      onToggleDisplayMode: () => {},
      onHideForSite: () => {
        hidden++;
      },
      onPositionChange: () => {},
    });

    capsule.show();
    const host = document.getElementById('tp-capsule-host');
    expect(host).not.toBeNull();
    expect(host?.shadowRoot).not.toBeNull();

    // Renderer clearAll must NOT remove the UI capsule host
    const renderer = new BilingualRenderer(document);
    renderer.clearAll();
    expect(document.getElementById('tp-capsule-host')).not.toBeNull();

    const closeBtn = host?.shadowRoot?.querySelector('.tp-cap-close') as HTMLElement;
    closeBtn.click();
    expect(hidden).toBe(1);
    expect(toggled).toBe(0);

    capsule.destroy();
    expect(document.getElementById('tp-capsule-host')).toBeNull();
  });

  it('switches between bilingual and translatedOnly losslessly while preserving heading links', () => {
    document.body.innerHTML = `
      <article>
        <h2><a href="https://example.com/post" target="_blank">Original Heading Link</a></h2>
        <p>Original body paragraph with <code>inline()</code> code.</p>
      </article>
    `;
    const originalHtml = document.body.innerHTML;

    const rule: ResolvedSiteRule = {
      autoTranslate: false,
      selectors: [],
      excludeSelectors: [],
      splitBr: false,
      insertMode: 'append',
      extraCss: '',
    };

    let seq = 0;
    const units = scanTranslationUnits(document.body, {
      rule,
      targetLang: '简体中文',
      preserveInlineCode: true,
      skipTargetLang: true,
      nextId: () => `m-${++seq}`,
      scannedElements: new WeakSet(),
    });

    expect(units).toHaveLength(2);
    expect(units[0]?.link?.href).toBe('https://example.com/post');

    const renderer = new BilingualRenderer(document);
    renderer.applyDisplayStyle(
      { ...DEFAULT_DISPLAY_STYLE, mode: 'translatedOnly' },
      'translatedOnly',
    );
    expect(document.documentElement.classList.contains('tp-mode-only')).toBe(true);

    const headingUnit = units[0]!;
    const bodyUnit = units[1]!;

    renderer.mountPending(headingUnit, 'quote');
    // Before text arrives, data-tp-ready must NOT be set so original text holds space
    expect(headingUnit.element.getAttribute('data-tp-ready')).toBeNull();

    renderer.markDone(headingUnit.id, '译文标题链接');
    expect(headingUnit.element.getAttribute('data-tp-ready')).toBe('1');
    const renderedLink = headingUnit.element.querySelector<HTMLAnchorElement>(
      '.tp-trans-link',
    );
    expect(renderedLink?.href).toBe('https://example.com/post');
    expect(renderedLink?.target).toBe('_blank');

    // On error, data-tp-ready is removed so original text stays visible
    renderer.mountPending(bodyUnit, 'quote');
    renderer.markDone(bodyUnit.id, '临时译文');
    expect(bodyUnit.element.getAttribute('data-tp-ready')).toBe('1');
    renderer.markError(bodyUnit.id, '网络错误');
    expect(bodyUnit.element.getAttribute('data-tp-ready')).toBeNull();

    // Instant switch back to bilingual
    renderer.setDisplayMode('bilingual');
    expect(document.documentElement.classList.contains('tp-mode-bilingual')).toBe(
      true,
    );
    expect(document.documentElement.classList.contains('tp-mode-only')).toBe(false);

    // Lossless restore
    renderer.clearAll();
    expect(document.documentElement.classList.contains('tp-mode-bilingual')).toBe(
      false,
    );
    expect(document.body.innerHTML).toBe(originalHtml);
  });
});

describe('YouTube webpage adapter, Polymer custom elements & dynamic comment scanning', () => {
  it('scans YouTube watch title, visible description, comments, replies, and lockup cards while ignoring #movie_player', () => {
    document.body.innerHTML = `
      <ytd-app>
        <div id="content">
          <ytd-page-manager id="page-manager">
            <ytd-watch-flexy video-id="l-vSSYEuO88">
              <div id="movie_player">
                <div class="ytp-caption-segment">Player CC subtitle should never be webpage-translated</div>
              </div>
              <div id="columns">
                <div id="primary">
                  <ytd-watch-metadata>
                    <div id="title">
                      <h1><yt-formatted-string>How Modern Compilers Optimize Loops</yt-formatted-string></h1>
                    </div>
                    <ytd-text-inline-expander id="description-inline-expander">
                      <yt-attributed-string id="attributed-snippet-text">
                        <span class="yt-core-attributed-string">Deep dive into vectorization and register allocation.</span>
                      </yt-attributed-string>
                      <div id="expanded" hidden>
                        <yt-attributed-string>
                          <span>Hidden expanded full description that should wait until unhidden.</span>
                        </yt-attributed-string>
                      </div>
                    </ytd-text-inline-expander>
                  </ytd-watch-metadata>

                  <ytd-comments id="comments">
                    <ytd-item-section-renderer id="sections">
                      <div id="contents">
                        <ytd-comment-thread-renderer>
                          <ytd-comment-view-model id="comment">
                            <div id="body">
                              <div id="main">
                                <div id="header"><a id="author-text">@compiler_fan</a></div>
                                <ytd-expander id="expander" max-number-of-lines="4">
                                  <div id="content">
                                    <yt-attributed-string id="content-text">
                                      <span class="yt-core-attributed-string">This explanation finally made loop unrolling click for me!</span>
                                    </yt-attributed-string>
                                  </div>
                                </ytd-expander>
                              </div>
                            </div>
                          </ytd-comment-view-model>
                          <div id="replies">
                            <ytd-comment-replies-renderer>
                              <ytd-comment-view-model is-reply>
                                <ytd-expander id="expander">
                                  <div id="content">
                                    <yt-attributed-string id="content-text">
                                      <span class="yt-core-attributed-string">Totally agree, especially the SIMD benchmark section.</span>
                                    </yt-attributed-string>
                                  </div>
                                </ytd-expander>
                              </ytd-comment-view-model>
                            </ytd-comment-replies-renderer>
                          </div>
                        </ytd-comment-thread-renderer>
                      </div>
                    </ytd-item-section-renderer>
                  </ytd-comments>
                </div>
                <div id="secondary">
                  <yt-lockup-view-model>
                    <yt-lockup-metadata-view-model>
                      <h3>
                        <a class="yt-lockup-metadata-view-model-wiz__title" href="/watch?v=next1">
                          <span class="yt-core-attributed-string">Understanding CPU Branch Prediction</span>
                        </a>
                      </h3>
                    </yt-lockup-metadata-view-model>
                  </yt-lockup-view-model>
                </div>
              </div>
            </ytd-watch-flexy>
          </ytd-page-manager>
        </div>
      </ytd-app>
    `;

    const match = resolveSiteConfig(
      new URL('https://www.youtube.com/watch?v=l-vSSYEuO88'),
      document,
      DEFAULT_SETTINGS,
    );
    expect(match.adapter?.id).toBe('youtube');

    let seq = 0;
    const scannedElements = new WeakSet<Element>();
    const scannedTexts = new WeakMap<Element, string>();
    const units = scanTranslationUnits(document.body, {
      rule: match.rule,
      targetLang: '简体中文',
      preserveInlineCode: true,
      skipTargetLang: true,
      nextId: () => `yt-${++seq}`,
      scannedElements,
      scannedTexts,
    });

    expect(units.map((u) => u.sourceText)).toEqual([
      'How Modern Compilers Optimize Loops',
      'Deep dive into vectorization and register allocation.',
      'This explanation finally made loop unrolling click for me!',
      'Totally agree, especially the SIMD benchmark section.',
      'Understanding CPU Branch Prediction',
    ]);

    // Simulate Polymer asynchronously inserting <span> into a newly scrolled empty #content-text
    const newCommentHost = document.createElement('yt-attributed-string');
    newCommentHost.id = 'content-text';
    const newCommentVm = document.createElement('ytd-comment-view-model');
    newCommentVm.appendChild(newCommentHost);
    document.querySelector('#contents')!.appendChild(newCommentVm);

    const asyncSpan = document.createElement('span');
    asyncSpan.className = 'yt-core-attributed-string';
    asyncSpan.textContent = 'Async hydrated comment after scrolling down!';
    newCommentHost.appendChild(asyncSpan);

    // Passing the inner <span> as mutation root must still match ancestor #content-text via closest()
    const asyncUnits = scanTranslationUnits(asyncSpan, {
      rule: match.rule,
      targetLang: '简体中文',
      preserveInlineCode: true,
      skipTargetLang: true,
      nextId: () => `yt-${++seq}`,
      scannedElements,
      scannedTexts,
    });
    expect(asyncUnits.map((u) => u.sourceText)).toEqual([
      'Async hydrated comment after scrolling down!',
    ]);

    // Mount translation on the comment, then simulate YouTube recycling #content-text on "Sort by Newest"
    const renderer = new BilingualRenderer(document);
    renderer.mountPending(asyncUnits[0]!, 'quote');
    renderer.markDone(asyncUnits[0]!.id, '滚动加载后的异步评论译文！');
    expect(newCommentHost.querySelectorAll('[data-tp-injected]').length).toBe(1);

    asyncSpan.textContent = 'Brand new top-of-list comment after sorting by newest!';
    const recycledUnits = scanTranslationUnits(asyncSpan, {
      rule: match.rule,
      targetLang: '简体中文',
      preserveInlineCode: true,
      skipTargetLang: true,
      nextId: () => `yt-${++seq}`,
      scannedElements,
      scannedTexts,
    });
    expect(newCommentHost.querySelectorAll('[data-tp-injected]').length).toBe(0);
    expect(recycledUnits.map((u) => u.sourceText)).toEqual([
      'Brand new top-of-list comment after sorting by newest!',
    ]);
  });

  it('traverses multi-level custom Web Components cleanly even in generic scanner mode', () => {
    document.body.innerHTML = `
      <div id="content">
        <ytd-page-manager>
          <ytd-watch-flexy>
            <div id="columns">
              <my-comment-list>
                <my-comment-item><span>First nested custom component comment.</span></my-comment-item>
                <my-comment-item><span>Second nested custom component comment.</span></my-comment-item>
              </my-comment-list>
            </div>
          </ytd-watch-flexy>
        </ytd-page-manager>
      </div>
    `;

    const genericRule: ResolvedSiteRule = {
      autoTranslate: false,
      selectors: [],
      excludeSelectors: [],
      splitBr: false,
      insertMode: 'append',
      extraCss: '',
    };

    let seq = 0;
    const units = scanTranslationUnits(document.body, {
      rule: genericRule,
      targetLang: '简体中文',
      preserveInlineCode: true,
      skipTargetLang: true,
      nextId: () => `g-${++seq}`,
      scannedElements: new WeakSet(),
    });

    expect(units.map((u) => u.sourceText)).toEqual([
      'First nested custom component comment.',
      'Second nested custom component comment.',
    ]);
  });

  it('matches modern GitHub Primer React About sidebar description', () => {
    document.body.innerHTML = `
      <div class="borderGrid__VCnF9i">
        <div class="sidebarSection__oqw6Y8 HideWhenNarrow__nfGOuR border-0">
          <h2 class="sectionHeading__4n11uG prc-Heading-Heading-MtWFE" data-component="Heading">
            <span>About</span>
          </h2>
          <p class="description__ej4leF prc-Text-Text-9mHv3" data-component="Text">
            Open-source Rust SIP/VoIP stack: SIP, WebRTC, SRTP and AI voice agents behind one API. RFC 7502-benchmarked.
          </p>
        </div>
      </div>
    `;

    const match = resolveSiteConfig(
      new URL('https://github.com/eisenzopf/rvoip'),
      document,
      DEFAULT_SETTINGS,
    );
    expect(match.adapter?.id).toBe('github');

    let seq = 0;
    const units = scanTranslationUnits(document.body, {
      rule: match.rule,
      targetLang: '简体中文',
      preserveInlineCode: true,
      skipTargetLang: true,
      nextId: () => `gh-${++seq}`,
      scannedElements: new WeakSet(),
    });

    expect(units.map((u) => u.sourceText)).toEqual([
      'Open-source Rust SIP/VoIP stack: SIP, WebRTC, SRTP and AI voice agents behind one API. RFC 7502-benchmarked.',
    ]);
  });

  it('preserves visual line breaks and blank lines (<br> and pre-wrap) while collapsing HTML source indentation', () => {
    // 1. YouTube pre-wrap multi-stanza comment
    const ytComment = document.createElement('yt-attributed-string');
    ytComment.id = 'content-text';
    ytComment.innerHTML = `<span class="yt-core-attributed-string yt-core-attributed-string--white-space-pre-wrap">“감사합니다.”\n\n머쓱한 두 손으로 담배 한 개비를 받아 들었다.\n그저 서로의 연기가 사라지는 곳을 바라보았다.</span>`;
    expect(extractElementText(ytComment, { preserveInlineCode: true })).toBe(
      '“감사합니다.”\n\n머쓱한 두 손으로 담배 한 개비를 받아 들었다.\n그저 서로의 연기가 사라지는 곳을 바라보았다.',
    );

    // 2. Normal <p> with pretty-printed HTML indentation + explicit <br> breaks
    const verseP = document.createElement('p');
    verseP.innerHTML = `
      First line of verse
      wrapped in HTML source<br>
      Second line after single br<br><br>
      Second stanza after double br
    `;
    expect(extractElementText(verseP, { preserveInlineCode: true })).toBe(
      'First line of verse wrapped in HTML source\nSecond line after single br\n\nSecond stanza after double br',
    );

    // 3. System prompt explicitly instructs LLM to mirror \n and \n\n
    const prompt = buildSystemPrompt('简体中文', true);
    expect(prompt).toContain('严格保持原文的换行与空行结构');
  });

  it('gracefully handles invalidated extension context without unhandled rejections', async () => {
    const g = globalThis as { chrome?: { runtime?: { id?: string } } };
    const prevChrome = g.chrome;
    g.chrome = { runtime: { id: undefined } };
    try {
      expect(isExtensionContextValid()).toBe(false);
      const fallback = await getSettings();
      expect(fallback.targetLang).toBe('简体中文');
      const saved = await saveSettings(fallback);
      expect(saved.targetLang).toBe('简体中文');

      const capsule = new EdgeCapsule(document, {
        onToggle: () => {},
        onToggleDisplayMode: () => {},
        onHideForSite: () => {},
        onPositionChange: () => {},
      });
      capsule.markStale();
      const host = document.getElementById('tp-capsule-host');
      expect(host?.shadowRoot?.querySelector('.tp-cap-label')?.textContent).toBe(
        '请刷新',
      );
      capsule.destroy();
    } finally {
      g.chrome = prevChrome;
    }
  });

  it('renders <li> items inline in translatedOnly mode so list ::marker bullets never wrap above text', () => {
    document.body.innerHTML = `
      <ul>
        <li><a href="https://alpo.ge/">Levent Alpoge website</a> and <a href="https://alpo.ge/remark.pdf">original announcement</a>.</li>
        <li><code>main.tex</code> is the entry point.</li>
      </ul>
    `;
    const originalHtml = document.body.innerHTML;

    let seq = 0;
    const units = scanTranslationUnits(document.body, {
      rule: {
        autoTranslate: false,
        selectors: [],
        excludeSelectors: [],
        splitBr: false,
        insertMode: 'append',
        extraCss: '',
      },
      targetLang: '简体中文',
      preserveInlineCode: true,
      skipTargetLang: true,
      nextId: () => `li-${++seq}`,
      scannedElements: new WeakSet(),
    });
    expect(units).toHaveLength(2);

    const renderer = new BilingualRenderer(document);
    renderer.applyDisplayStyle(
      { ...DEFAULT_DISPLAY_STYLE, mode: 'translatedOnly' },
      'translatedOnly',
    );

    for (const u of units) {
      renderer.mountPending(u, 'quote');
      renderer.markDone(u.id, `译文项 ${u.id}`);
    }

    const styleCss = document.getElementById('tp-global-style')?.textContent ?? '';
    expect(styleCss).toContain(
      ':is(li, summary, span)[data-tp-host="block"][data-tp-ready="1"] > .tp-trans',
    );
    expect(styleCss).toContain('display: inline !important;');

    renderer.clearAll();
    expect(document.body.innerHTML).toBe(originalHtml);
  });

  it('dynamically syncs and cleans up DNR Origin-removal rules per configured model domain and filters audio models', async () => {
    expect(
      extractApiOrigins([
        'https://index-translate.bilibili.com/v1',
        'https://index-translate.bilibili.com/v1/chat/completions',
        'http://localhost:11434/v1',
        'not-a-valid-url',
      ]),
    ).toEqual([
      'http://localhost:11434',
      'https://index-translate.bilibili.com',
    ]);

    let activeRules: DnrModifyHeaderRule[] = [];
    const fakeDnr = {
      async getDynamicRules() {
        return activeRules.map((r) => ({ id: r.id }));
      },
      async updateDynamicRules(opts: {
        removeRuleIds?: number[];
        addRules?: DnrModifyHeaderRule[];
      }) {
        const removeSet = new Set(opts.removeRuleIds ?? []);
        activeRules = activeRules.filter((r) => !removeSet.has(r.id));
        activeRules.push(...(opts.addRules ?? []));
      },
    };

    const manager = new OriginRuleManager(
      () => fakeDnr,
      () => 'ext-id-12345',
    );

    await manager.syncProfiles([
      {
        ...DEFAULT_SETTINGS.profiles[0]!,
        baseUrl: 'https://index-translate.bilibili.com/v1',
      },
      {
        ...DEFAULT_SETTINGS.profiles[0]!,
        id: 'p2',
        baseUrl: 'https://api.deepseek.com/v1',
      },
    ]);

    expect(activeRules).toHaveLength(2);
    expect(activeRules[0]?.id).toBe(ORIGIN_RULE_ID_BASE);
    expect(activeRules[0]?.condition.initiatorDomains).toEqual(['ext-id-12345']);
    expect(activeRules.map((r) => r.condition.urlFilter)).toEqual([
      '|https://api.deepseek.com/',
      '|https://index-translate.bilibili.com/',
    ]);

    // Deleting a profile automatically removes its Origin rule
    await manager.syncProfiles([
      {
        ...DEFAULT_SETTINGS.profiles[0]!,
        baseUrl: 'https://api.deepseek.com/v1',
      },
    ]);
    expect(activeRules).toHaveLength(1);
    expect(activeRules[0]?.condition.urlFilter).toBe(
      '|https://api.deepseek.com/',
    );

    // Verify fetchAvailableModels omits credentials and filters audio-only models via metadata
    const origFetch = globalThis.fetch;
    let capturedInit: RequestInit | undefined;
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedInit = init;
      return new Response(
        JSON.stringify({
          data: [
            { id: 'Index-Translate-35B-A3B', type: 'chat', model_type: 'vlm' },
            { id: 'Index-Translate-9B', type: 'chat', model_type: 'llm' },
            {
              id: 'Index-Echo-S2TT-9B',
              type: 'audio',
              capabilities: { chat: false },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    try {
      const models = await fetchAvailableModels(
        'https://index-translate.bilibili.com/v1',
        '',
      );
      expect(capturedInit?.credentials).toBe('omit');
      expect(models).toEqual(['Index-Translate-35B-A3B', 'Index-Translate-9B']);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('translates inline video titles and comment spans beside sibling action divs while skipping uploader/buttons', () => {
    document.body.innerHTML = `
      <div class="thumbnail-info-wrapper clearfix">
        <div class="videoUploaderBlock">
          <div class="usernameWrapper">
            <div class="usernameWrap">
              <a href="/model/example-user" title="Example User">Example User</a>
            </div>
            <span class="verified-icon main-sprite tooltipTrig" data-title="已验证创作者"></span>
          </div>
          <div class="videoDetailBlock">
            <span class="views"><i></i><var>128K</var></span>
            <var class="added">3 months ago</var>
          </div>
        </div>
        <div class="vidTitleWrapper">
          <span class="title">
            <a href="/view_video.php?viewkey=abc123def456" class="thumbnailTitle wordBreakWord">
              How Deep Sea Submarines Withstand Extreme Pressure
            </a>
          </span>
          <div class="rightAlign moreActionMenuButton">
            <span class="ph-icon-kebab-menu"></span>
          </div>
        </div>
      </div>

      <div class="commentMessage">
        <span data-ts-done="1">5+5=11🤔</span>
        <div class="actionButtonsBlock">
          <span class="voteTotal">4</span>
          <div class="replyBlock">
            <a class="commentBtn buttonClass generalBtn reply" href="/signup">
              <span>• Reply</span>
            </a>
          </div>
        </div>
      </div>

      <div class="commentMessage">
        <span data-ts-done="1">The camera work in the second half was genuinely breathtaking!</span>
        <div class="actionButtonsBlock">
          <span class="voteTotal">12</span>
          <div class="replyBlock">
            <a class="commentBtn buttonClass generalBtn reply" href="/signup">
              <span>• Reply</span>
            </a>
          </div>
        </div>
      </div>
    `;

    const genericRule: ResolvedSiteRule = {
      autoTranslate: false,
      selectors: [],
      excludeSelectors: [],
      splitBr: false,
      insertMode: 'append',
      extraCss: '',
    };

    let seq = 0;
    const units = scanTranslationUnits(document.body, {
      rule: genericRule,
      targetLang: '简体中文',
      preserveInlineCode: true,
      skipTargetLang: true,
      nextId: () => `vid-${++seq}`,
      scannedElements: new WeakSet(),
    });

    // Must translate ONLY the video title and the prose comment — NOT "Example User", "5+5=11🤔", "4", or "• Reply"
    expect(units.map((u) => u.sourceText)).toEqual([
      'How Deep Sea Submarines Withstand Extreme Pressure',
      'The camera work in the second half was genuinely breathtaking!',
    ]);

    // Video title unit should preserve the anchor link and mount directly on <span class="title">
    expect(units[0]?.element.classList.contains('title')).toBe(true);
    expect(units[0]?.link?.href).toContain('/view_video.php?viewkey=abc123def456');

    // Comment unit should mount directly on the comment <span>, leaving sibling .actionButtonsBlock untouched
    expect(units[1]?.element.tagName).toBe('SPAN');
    expect(units[1]?.element.nextElementSibling?.classList.contains('actionButtonsBlock')).toBe(
      true,
    );
  });

  it('halts cleanly mid-flush if batcher.clear() is triggered synchronously inside onBatch', () => {
    let dispatched = 0;
    let batcherRef: ViewportBatcher | null = null;
    const batcher = new ViewportBatcher({
      maxItems: 2,
      maxChars: 1000,
      onBatch: () => {
        dispatched++;
        batcherRef?.clear();
        batcherRef = null;
      },
    });
    batcherRef = batcher;

    const dummyEl = document.createElement('p');
    const makeUnit = (id: string) => ({
      id,
      element: dummyEl,
      sourceText: 'Sample text',
      insertMode: 'append' as const,
    });

    const list = [makeUnit('1'), makeUnit('2'), makeUnit('3')];
    for (const u of list) {
      if (!batcherRef) break;
      batcherRef.enqueue(u);
    }
    expect(dispatched).toBe(1);
  });
});
