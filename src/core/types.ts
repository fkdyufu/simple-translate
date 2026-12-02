export type InsertMode = 'append' | 'after';

export type DisplayTheme = 'subtle' | 'quote' | 'underline' | 'accent';

export type DisplayMode = 'bilingual' | 'translatedOnly';

export type SiteDisplayMode = 'inherit' | DisplayMode;

export type CapsuleMode = 'smart' | 'always' | 'off';

export interface ModelProfile {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
  maxConcurrency: number;
  batchMaxItems: number;
  batchMaxChars: number;
  systemPrompt?: string;
}

export interface SiteRule {
  id: string;
  name: string;
  // 匹配模式：
  // - 域名形式：如 "news.ycombinator.com" 或 "*.reddit.com"
  // - 路径通配：如 "github.com/*/issues/*"
  // - 正则形式：以 "/" 开头结尾，如 "/^https:\\/\\/arxiv\\.org\\/html\\//"
  match: string;
  enabled: boolean;
  autoTranslate?: boolean;
  /** 限定扫描的 CSS 选择器；留空则使用通用智能段落扫描器 */
  selectors?: string[];
  /** 排除扫描的 CSS 选择器 */
  excludeSelectors?: string[];
  /** 是否按 <br> / <br><br> 拆分容器内段落（适配老旧论坛与评论区） */
  splitBr?: boolean;
  /** 译文插入模式：append（块内末尾）或 after（块后同级节点） */
  insertMode?: InsertMode;
  /** 单站覆盖展示模式：跟随全局 / 双语对照 / 仅显示译文 */
  displayMode?: SiteDisplayMode;
  /** 翻译开启时临时注入该站点的排版修复 CSS，关闭翻译自动卸载 */
  extraCss?: string;
  /** 提供给大模型的额外站点领域提示 */
  contextHint?: string;
}

export interface ResolvedSiteRule {
  adapterId?: string;
  adapterName?: string;
  ruleId?: string;
  ruleName?: string;
  autoTranslate: boolean;
  selectors: string[];
  excludeSelectors: string[];
  splitBr: boolean;
  insertMode: InsertMode;
  displayMode?: DisplayMode;
  extraCss: string;
  contextHint?: string;
}

export interface DisplayStyle {
  mode: DisplayMode;
  theme: DisplayTheme;
  fontScale: number;
  opacity: number;
  marginTop: number;
  customCss: string;
}

export interface SubtitleSettings {
  mode: DisplayMode;
  preferHumanTargetTrack: boolean;
  lookaheadSeconds: number;
  fontScale: number;
  bottomPercent: number;
  backgroundOpacity: number;
}

export interface ExtensionSettings {
  targetLang: string;
  activeProfileId: string;
  profiles: ModelProfile[];
  autoTranslateDomains: string[];
  siteRules: SiteRule[];
  disabledAdapterIds: string[];
  display: DisplayStyle;
  subtitle: SubtitleSettings;
  capsuleMode: CapsuleMode;
  capsuleTopPercent: number;
  hiddenCapsuleDomains: string[];
  preserveInlineCode: boolean;
  skipTargetLang: boolean;
}

export interface LinkTargetInfo {
  href: string;
  target?: string;
  rel?: string;
}

export interface TranslationUnit {
  id: string;
  /** 宿主块级元素（用于 IntersectionObserver 监听与上下文归属） */
  element: HTMLElement;
  /** 清洗后提交给大模型的源文本 */
  sourceText: string;
  /** 译文挂载模式 */
  insertMode: InsertMode;
  /** 若源标题本身是一个链接，保留其跳转地址以便仅译文模式下仍可点击 */
  link?: LinkTargetInfo;
  /**
   * 若存在，译文将直接插入到该 DOM 节点之后（用于 splitBr 场景，
   * 在不修改原文文本节点的情况下将译文精准插入 <br> 之前）
   */
  mountAfterNode?: Node;
  /** 代码级 SiteAdapter 提供的自定义挂载钩子 */
  customMount?: (unit: TranslationUnit, el: HTMLElement) => void;
}

export interface SiteAdapter {
  id: string;
  name: string;
  description: string;
  /** 可选匹配域名展示说明（仅用于设置页展示） */
  matchHint: string;
  matches: (url: URL, doc: Document) => boolean;
  rule?: Partial<Omit<SiteRule, 'id' | 'name' | 'match' | 'enabled'>>;
  extractUnits?: (
    root: ParentNode,
    doc: Document,
    rule: ResolvedSiteRule,
  ) => TranslationUnit[];
  mountTranslation?: (unit: TranslationUnit, el: HTMLElement) => void;
  getContextHint?: (doc: Document) => string | undefined;
}

export interface PageTranslationStatus {
  active: boolean;
  hostname: string;
  autoTranslate: boolean;
  translatedCount: number;
  pendingCount: number;
  errorCount: number;
  matchedAdapterName?: string;
  matchedRuleName?: string;
  displayMode: DisplayMode;
  capsuleHiddenOnSite?: boolean;
  lastError?: string;
}

export type ContentMessage =
  | { type: 'GET_PAGE_STATUS' }
  | { type: 'TOGGLE_TRANSLATE' }
  | { type: 'TOGGLE_DISPLAY_MODE' }
  | { type: 'RETRANSLATE_PAGE' }
  | { type: 'SET_AUTO_TRANSLATE'; enabled: boolean }
  | { type: 'SET_CAPSULE_HIDDEN'; hidden: boolean };

export type BackgroundMessage =
  | { type: 'TEST_PROFILE'; profile: ModelProfile; targetLang: string }
  | { type: 'FETCH_MODELS'; baseUrl: string; apiKey: string }
  | { type: 'CLEAR_CACHE' }
  | { type: 'GET_CACHE_STATS' };

export interface FetchModelsResult {
  ok: boolean;
  models?: string[];
  error?: string;
}

export interface TestProfileResult {
  ok: boolean;
  sample?: string;
  latencyMs?: number;
  error?: string;
}

export interface TranslateBatchRequest {
  type: 'TRANSLATE_BATCH';
  requestId: string;
  profileId?: string;
  pageTitle: string;
  contextHint?: string;
  targetLang: string;
  items: Array<{ id: string; text: string }>;
}

export type TranslateStreamEvent =
  | { type: 'ITEM_DELTA'; requestId: string; itemId: string; text: string }
  | { type: 'ITEM_DONE'; requestId: string; itemId: string; text: string; cached: boolean }
  | { type: 'ITEM_ERROR'; requestId: string; itemId: string; error: string }
  | { type: 'BATCH_DONE'; requestId: string }
  | { type: 'BATCH_ERROR'; requestId: string; error: string };
