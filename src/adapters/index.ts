import type {
  ExtensionSettings,
  ResolvedSiteRule,
  SiteAdapter,
  SiteRule,
} from '@/core/types';
import { matchUrlPattern } from '@/core/url-match';
import { githubAdapter } from './github';
import { hackerNewsAdapter } from './hacker-news';
import { redditAdapter } from './reddit';
import { youtubeAdapter } from './youtube';

/**
 * 内置代码级站点适配器注册表。
 * 需要针对新特殊排版网站做代码级优化时，只需在 src/adapters/ 新增文件并注册到此数组即可。
 */
export const BUILTIN_ADAPTERS: SiteAdapter[] = [
  youtubeAdapter,
  hackerNewsAdapter,
  githubAdapter,
  redditAdapter,
];

export interface ResolvedSiteMatch {
  adapter?: SiteAdapter;
  userRule?: SiteRule;
  rule: ResolvedSiteRule;
}

/**
 * 合并“内置 SiteAdapter + 用户声明式 SiteRule + 域名自动翻译列表”，生成当前页面的最终生效规则。
 * 优先级：用户自定义 SiteRule > 内置 SiteAdapter > 通用默认配置。
 */
export function resolveSiteConfig(
  url: URL,
  doc: Document,
  settings: ExtensionSettings,
): ResolvedSiteMatch {
  const disabledSet = new Set(settings.disabledAdapterIds);

  const adapter = BUILTIN_ADAPTERS.find(
    (a) => !disabledSet.has(a.id) && safeAdapterMatch(a, url, doc),
  );

  const userRule = settings.siteRules.find(
    (r) => r.enabled && matchUrlPattern(r.match, url),
  );

  const hostname = url.hostname.toLowerCase();
  const domainAuto = settings.autoTranslateDomains.some(
    (d) => hostname === d || hostname.endsWith(`.${d}`),
  );

  const adapterRule = adapter?.rule;

  const selectors =
    userRule?.selectors && userRule.selectors.length > 0
      ? cleanList(userRule.selectors)
      : cleanList(adapterRule?.selectors ?? []);

  const excludeSelectors = Array.from(
    new Set([
      ...cleanList(adapterRule?.excludeSelectors ?? []),
      ...cleanList(userRule?.excludeSelectors ?? []),
    ]),
  );

  const extraCssParts = [
    adapterRule?.extraCss?.trim() ?? '',
    userRule?.extraCss?.trim() ?? '',
  ].filter(Boolean);

  const adapterContext = adapter?.getContextHint?.(doc) ?? adapterRule?.contextHint;
  const contextHint =
    userRule?.contextHint?.trim() || adapterContext?.trim() || undefined;

  const resolvedSiteDisplayMode =
    userRule?.displayMode && userRule.displayMode !== 'inherit'
      ? userRule.displayMode
      : adapterRule?.displayMode && adapterRule.displayMode !== 'inherit'
        ? adapterRule.displayMode
        : undefined;

  const rule: ResolvedSiteRule = {
    adapterId: adapter?.id,
    adapterName: adapter?.name,
    ruleId: userRule?.id,
    ruleName: userRule?.name,
    autoTranslate: Boolean(
      userRule?.autoTranslate ?? adapterRule?.autoTranslate ?? domainAuto,
    ),
    selectors,
    excludeSelectors,
    splitBr: userRule?.splitBr ?? adapterRule?.splitBr ?? false,
    insertMode: userRule?.insertMode ?? adapterRule?.insertMode ?? 'append',
    displayMode: resolvedSiteDisplayMode,
    extraCss: extraCssParts.join('\n\n'),
    contextHint,
  };

  // Domain quick toggle always enables autoTranslate if present
  if (domainAuto) {
    rule.autoTranslate = true;
  }

  return { adapter, userRule, rule };
}

function safeAdapterMatch(
  adapter: SiteAdapter,
  url: URL,
  doc: Document,
): boolean {
  try {
    return adapter.matches(url, doc);
  } catch {
    return false;
  }
}

function cleanList(items: string[]): string[] {
  return items.map((s) => s.trim()).filter(Boolean);
}
