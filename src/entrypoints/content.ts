import { defineContentScript } from 'wxt/utils/define-content-script';
import { browser } from 'wxt/browser';
import { resolveSiteConfig, type ResolvedSiteMatch } from '@/adapters';
import { ViewportBatcher } from '@/core/batcher';
import { EdgeCapsule } from '@/core/capsule';
import { detectForeignContentOnPage } from '@/core/lang-detect';
import { PageObserver } from '@/core/observer';
import { BilingualRenderer } from '@/core/renderer';
import { scanTranslationUnits } from '@/core/scanner';
import {
  getActiveProfile,
  getSettings,
  isContextInvalidatedError,
  isExtensionContextValid,
  onSettingsChange,
  updateSettings,
} from '@/core/storage';
import { shouldTranslateText } from '@/core/text-filter';
import type {
  ContentMessage,
  DisplayMode,
  ExtensionSettings,
  PageTranslationStatus,
  TranslateBatchRequest,
  TranslateStreamEvent,
  TranslationUnit,
} from '@/core/types';

class PageTranslator {
  private settings: ExtensionSettings | null = null;
  private siteMatch: ResolvedSiteMatch | null = null;
  private active = false;
  private port: ReturnType<typeof browser.runtime.connect> | null = null;

  private readonly renderer = new BilingualRenderer(document);
  private readonly capsule: EdgeCapsule;
  private readonly observer: PageObserver;
  private batcher: ViewportBatcher | null = null;
  private langMutationObserver: MutationObserver | null = null;
  private langCheckTimer: ReturnType<typeof setTimeout> | null = null;
  private unwatchSettings: (() => void) | null = null;
  private disposed = false;

  private scannedElements = new WeakSet<Element>();
  private scannedTexts = new WeakMap<Element, string>();
  private readonly pendingIds = new Set<string>();
  private readonly doneIds = new Set<string>();
  private readonly errorIds = new Set<string>();
  private readonly requestItemIds = new Map<string, string[]>();

  private unitSeq = 0;
  private requestSeq = 0;
  private lastError: string | undefined;
  private lastHref = location.href;
  private lastPageKey = getLogicalPageKey(location.href);

  constructor() {
    this.capsule = new EdgeCapsule(document, {
      onToggle: () => {
        void this.toggle().catch((err) => this.handleAsyncError(err));
      },
      onToggleDisplayMode: () => {
        void this.toggleDisplayMode().catch((err) => this.handleAsyncError(err));
      },
      onHideForSite: () => {
        void this.setCapsuleHiddenForCurrentDomain(true).catch((err) =>
          this.handleAsyncError(err),
        );
      },
      onPositionChange: (topPercent) => {
        if (!isExtensionContextValid()) return;
        void updateSettings((curr) => ({
          ...curr,
          capsuleTopPercent: topPercent,
        })).catch((err) => this.handleAsyncError(err));
      },
    });

    this.renderer.setRetryHandler((unit) => {
      if (!this.active) return;
      this.errorIds.delete(unit.id);
      this.pendingIds.add(unit.id);
      this.syncCapsuleState();
      this.renderer.mountPending(unit, this.settings?.display.theme ?? 'quote');
      this.dispatchBatch([unit]);
    });

    this.observer = new PageObserver({
      onUnitsVisible: (units) => {
        if (!isExtensionContextValid()) {
          this.dispose();
          return;
        }
        if (!this.active || !this.batcher) return;
        const theme = this.settings?.display.theme ?? 'quote';
        for (const unit of units) {
          if (!this.active || !this.batcher) break;
          this.pendingIds.add(unit.id);
          this.renderer.mountPending(unit, theme);
          this.batcher.enqueue(unit);
        }
        if (this.active) {
          this.syncCapsuleState();
        }
      },
      onSubtreeAdded: (nodes) => {
        if (!isExtensionContextValid()) {
          this.dispose();
          return;
        }
        if (!this.active) return;
        if (location.href !== this.lastHref) {
          if (this.handlePossibleSpaNavigation()) {
            return;
          }
        }
        for (const node of nodes) {
          if (!this.active) break;
          this.scanAndObserve(node);
        }
      },
    });
  }

  private readonly onSpaNavigate = () => {
    this.handlePossibleSpaNavigation();
  };

  async init(): Promise<void> {
    if (!isExtensionContextValid()) return;
    this.settings = await getSettings();
    if (!isExtensionContextValid() || this.disposed) return;

    this.refreshSiteConfig();
    this.capsule.setTopPercent(this.settings.capsuleTopPercent);
    this.syncCapsuleVisibility();
    this.setupIdleLangWatcher();

    window.addEventListener('yt-navigate-finish', this.onSpaNavigate);
    window.addEventListener('popstate', this.onSpaNavigate);

    this.unwatchSettings = onSettingsChange((nextSettings) => {
      if (this.disposed || !isExtensionContextValid()) return;
      const prev = this.settings;
      this.settings = nextSettings;
      this.refreshSiteConfig();
      this.capsule.setTopPercent(nextSettings.capsuleTopPercent);
      this.syncCapsuleVisibility();
      this.syncCapsuleState();

      if (this.active) {
        this.renderer.applyDisplayStyle(
          nextSettings.display,
          this.getEffectiveDisplayMode(),
        );
        this.renderer.updateThemeClass(nextSettings.display.theme);
        if (this.siteMatch) {
          this.renderer.applySiteExtraCss(this.siteMatch.rule.extraCss);
        }
        const profile = getActiveProfile(nextSettings);
        this.batcher?.updateLimits(profile.batchMaxItems, profile.batchMaxChars);

        if (
          prev &&
          (prev.targetLang !== nextSettings.targetLang ||
            prev.activeProfileId !== nextSettings.activeProfileId)
        ) {
          this.retranslate();
        }
      }
    });

    if (isExtensionContextValid()) {
      try {
        browser.runtime.onMessage.addListener((rawMsg: unknown) => {
          if (this.disposed || !isExtensionContextValid()) return;
          const msg = rawMsg as ContentMessage | undefined;
          if (!msg || typeof msg !== 'object') return;

          if (msg.type === 'GET_PAGE_STATUS') {
            return Promise.resolve(this.getStatus());
          }
          if (msg.type === 'TOGGLE_TRANSLATE') {
            return this.toggle().then(() => this.getStatus());
          }
          if (msg.type === 'TOGGLE_DISPLAY_MODE') {
            return this.toggleDisplayMode().then(() => this.getStatus());
          }
          if (msg.type === 'RETRANSLATE_PAGE') {
            this.retranslate();
            return Promise.resolve(this.getStatus());
          }
          if (msg.type === 'SET_AUTO_TRANSLATE') {
            return this.setAutoTranslateForCurrentDomain(msg.enabled).then(() =>
              this.getStatus(),
            );
          }
          if (msg.type === 'SET_CAPSULE_HIDDEN') {
            return this.setCapsuleHiddenForCurrentDomain(msg.hidden).then(() =>
              this.getStatus(),
            );
          }
          return undefined;
        });
      } catch {
        return;
      }
    }

    if (this.siteMatch?.rule.autoTranslate) {
      await this.start();
    }
  }

  getStatus(): PageTranslationStatus {
    return {
      active: this.active,
      hostname: location.hostname,
      autoTranslate: Boolean(this.siteMatch?.rule.autoTranslate),
      translatedCount: this.doneIds.size,
      pendingCount: this.pendingIds.size,
      errorCount: this.errorIds.size,
      matchedAdapterName: this.siteMatch?.rule.adapterName,
      matchedRuleName: this.siteMatch?.rule.ruleName,
      displayMode: this.getEffectiveDisplayMode(),
      capsuleHiddenOnSite: this.isCapsuleHiddenForHost(),
      lastError: this.lastError,
    };
  }

  private getEffectiveDisplayMode(): DisplayMode {
    return (
      this.siteMatch?.rule.displayMode ??
      this.settings?.display.mode ??
      'bilingual'
    );
  }

  async toggleDisplayMode(): Promise<void> {
    if (!isExtensionContextValid()) {
      this.handleInvalidatedContext(true);
      return;
    }
    // When YouTube video subtitles are active and webpage translation is idle,
    // let youtube.content.ts handle Alt+S for video subtitle mode exclusively.
    if (
      !this.active &&
      document.documentElement.hasAttribute('data-tp-yt-sub-active')
    ) {
      return;
    }

    const current = this.getEffectiveDisplayMode();
    const nextMode: DisplayMode =
      current === 'bilingual' ? 'translatedOnly' : 'bilingual';

    // If a site-specific rule overrode displayMode, update that rule; otherwise update global display.mode
    const ruleId = this.siteMatch?.userRule?.id;
    const hasRuleOverride =
      ruleId &&
      this.siteMatch?.userRule?.displayMode &&
      this.siteMatch.userRule.displayMode !== 'inherit';

    this.settings = await updateSettings((curr) => {
      if (hasRuleOverride) {
        return {
          ...curr,
          siteRules: curr.siteRules.map((r) =>
            r.id === ruleId ? { ...r, displayMode: nextMode } : r,
          ),
        };
      }
      return {
        ...curr,
        display: { ...curr.display, mode: nextMode },
      };
    });

    this.refreshSiteConfig();
    if (this.active) {
      this.renderer.setDisplayMode(this.getEffectiveDisplayMode());
    } else {
      // Convenient UX: switching mode via capsule right-click or Alt+S while idle also starts translation!
      await this.start();
    }
    this.syncCapsuleState();
  }

  async toggle(): Promise<void> {
    if (!isExtensionContextValid()) {
      this.handleInvalidatedContext(true);
      return;
    }
    if (this.active) {
      this.stop();
    } else {
      await this.start();
    }
  }

  retranslate(): void {
    if (!isExtensionContextValid()) {
      this.handleInvalidatedContext(true);
      return;
    }
    if (!this.active) {
      void this.start().catch((err) => this.handleAsyncError(err));
      return;
    }
    this.stop();
    void this.start().catch((err) => this.handleAsyncError(err));
  }

  async start(): Promise<void> {
    if (this.active || this.disposed) return;
    if (!isExtensionContextValid()) {
      this.handleInvalidatedContext(true);
      return;
    }
    if (!this.settings) {
      this.settings = await getSettings();
    }
    this.refreshSiteConfig();
    if (!this.siteMatch || !document.body) return;

    this.active = true;
    this.lastError = undefined;
    this.lastHref = location.href;
    this.lastPageKey = getLogicalPageKey(location.href);
    this.scannedElements = new WeakSet<Element>();
    this.scannedTexts = new WeakMap<Element, string>();
    this.pendingIds.clear();
    this.doneIds.clear();
    this.errorIds.clear();
    this.requestItemIds.clear();

    this.renderer.applyDisplayStyle(
      this.settings.display,
      this.getEffectiveDisplayMode(),
    );
    this.renderer.applySiteExtraCss(this.siteMatch.rule.extraCss);

    const profile = getActiveProfile(this.settings);
    this.batcher = new ViewportBatcher({
      windowMs: 80,
      maxItems: profile.batchMaxItems,
      maxChars: profile.batchMaxChars,
      onBatch: (units) => this.dispatchBatch(units),
    });

    this.ensurePort();
    this.observer.start(document.body);
    this.scanAndObserve(document.body);
    this.syncCapsuleVisibility();
    this.syncCapsuleState();
  }

  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.observer.stop();
    this.batcher?.clear();
    this.batcher = null;

    if (this.port) {
      try {
        this.port.disconnect();
      } catch {
        // Ignore already disconnected port
      }
      this.port = null;
    }

    this.renderer.clearAll();
    this.scannedElements = new WeakSet<Element>();
    this.scannedTexts = new WeakMap<Element, string>();
    this.pendingIds.clear();
    this.doneIds.clear();
    this.errorIds.clear();
    this.requestItemIds.clear();
    this.lastError = undefined;
    this.syncCapsuleState();
    this.syncCapsuleVisibility();
  }

  private isCapsuleHiddenForHost(): boolean {
    if (!this.settings) return false;
    const host = location.hostname.toLowerCase();
    return this.settings.hiddenCapsuleDomains.some(
      (d) => host === d || host.endsWith(`.${d}`),
    );
  }

  private syncCapsuleState(): void {
    this.capsule.setState({
      active: this.active,
      loading: this.active && this.pendingIds.size > 0,
      displayMode: this.getEffectiveDisplayMode(),
    });
  }

  private syncCapsuleVisibility(): void {
    if (!this.settings) return;
    const mode = this.settings.capsuleMode;

    if (mode === 'off' || this.isCapsuleHiddenForHost()) {
      this.capsule.hide();
      return;
    }

    // Always keep visible while actively translating so user can 1-click restore original
    if (this.active || mode === 'always') {
      this.capsule.show();
      return;
    }

    const report = detectForeignContentOnPage(document, this.settings.targetLang);
    if (report.hasForeignContent) {
      this.capsule.show();
    } else {
      this.capsule.hide();
    }
  }

  /**
   * 针对 SPA 异步加载和混排动态信息流（如 X / Reddit / GitHub）：
   * 在页面未开启翻译时，低开销防抖监听 DOM 内容更新，确保外文刷出后胶囊能自动浮现。
   */
  private setupIdleLangWatcher(): void {
    if (!document.body || typeof MutationObserver === 'undefined') return;
    this.langMutationObserver?.disconnect();

    this.langMutationObserver = new MutationObserver((records) => {
      if (!isExtensionContextValid()) {
        this.dispose();
        return;
      }
      if (this.active) return;
      if (!this.settings || this.settings.capsuleMode !== 'smart') return;
      if (this.isCapsuleHiddenForHost()) return;

      let meaningfulChange = false;
      for (const r of records) {
        for (const n of Array.from(r.addedNodes)) {
          if (n.nodeType !== Node.ELEMENT_NODE) continue;
          const el = n as HTMLElement;
          if (
            el.hasAttribute('data-tp-injected') ||
            el.hasAttribute('data-tp-injected-ui')
          ) {
            continue;
          }
          meaningfulChange = true;
          break;
        }
        if (meaningfulChange) break;
      }

      if (!meaningfulChange) return;
      if (this.langCheckTimer) return;

      this.langCheckTimer = setTimeout(() => {
        this.langCheckTimer = null;
        this.syncCapsuleVisibility();
      }, 480);
    });

    this.langMutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  private async setCapsuleHiddenForCurrentDomain(hidden: boolean): Promise<void> {
    const host = location.hostname.toLowerCase();
    if (!host) return;
    this.settings = await updateSettings((curr) => {
      const nextDomains = hidden
        ? Array.from(new Set([...curr.hiddenCapsuleDomains, host]))
        : curr.hiddenCapsuleDomains.filter((d) => d !== host);
      return { ...curr, hiddenCapsuleDomains: nextDomains };
    });
    this.syncCapsuleVisibility();
  }

  private async setAutoTranslateForCurrentDomain(enabled: boolean): Promise<void> {
    const host = location.hostname.toLowerCase();
    if (!host) return;
    this.settings = await updateSettings((curr) => {
      const nextDomains = enabled
        ? Array.from(new Set([...curr.autoTranslateDomains, host]))
        : curr.autoTranslateDomains.filter((d) => d !== host);
      return { ...curr, autoTranslateDomains: nextDomains };
    });
    this.refreshSiteConfig();
    if (enabled && !this.active) {
      await this.start();
    }
  }

  private refreshSiteConfig(): void {
    if (!this.settings) return;
    try {
      this.siteMatch = resolveSiteConfig(
        new URL(location.href),
        document,
        this.settings,
      );
    } catch {
      this.siteMatch = null;
    }
  }

  private scanAndObserve(root: ParentNode): void {
    if (!this.active || !this.settings || !this.siteMatch) return;
    const { adapter, rule } = this.siteMatch;

    let units: TranslationUnit[];

    if (adapter?.extractUnits) {
      const extracted = adapter.extractUnits(root, document, rule);
      units = extracted.filter((u) => {
        if (this.scannedElements.has(u.element) && !u.mountAfterNode) {
          return false;
        }
        if (
          !shouldTranslateText(u.sourceText, {
            targetLang: this.settings!.targetLang,
            skipTargetLang: this.settings!.skipTargetLang,
          })
        ) {
          return false;
        }
        if (!u.mountAfterNode) {
          this.scannedElements.add(u.element);
        }
        return true;
      });
    } else {
      units = scanTranslationUnits(root, {
        rule,
        targetLang: this.settings.targetLang,
        preserveInlineCode: this.settings.preserveInlineCode,
        skipTargetLang: this.settings.skipTargetLang,
        nextId: () => `tp-u-${++this.unitSeq}`,
        scannedElements: this.scannedElements,
        scannedTexts: this.scannedTexts,
      });
    }

    if (adapter?.mountTranslation) {
      const mountHook = adapter.mountTranslation;
      units = units.map((u) => (u.customMount ? u : { ...u, customMount: mountHook }));
    }

    if (units.length > 0) {
      this.observer.observeUnits(units);
    }
  }

  private ensurePort(): void {
    if (this.port) return;
    if (!isExtensionContextValid()) {
      this.handleInvalidatedContext(true);
      return;
    }
    let port: ReturnType<typeof browser.runtime.connect>;
    try {
      port = browser.runtime.connect({ name: 'tp-translate-stream' });
    } catch (err) {
      if (isContextInvalidatedError(err) || !isExtensionContextValid()) {
        this.handleInvalidatedContext(true);
        return;
      }
      throw err;
    }
    this.port = port;

    port.onMessage.addListener((rawEvent: unknown) => {
      if (!this.active) return;
      const event = rawEvent as TranslateStreamEvent;
      this.handleStreamEvent(event);
    });

    port.onDisconnect.addListener(() => {
      if (this.port === port) {
        this.port = null;
      }
    });
  }

  private dispatchBatch(units: TranslationUnit[]): void {
    if (!this.active || !this.settings || units.length === 0) return;
    this.ensurePort();
    if (!this.port) return;

    const requestId = `req-${++this.requestSeq}`;
    this.requestItemIds.set(
      requestId,
      units.map((u) => u.id),
    );

    const payload: TranslateBatchRequest = {
      type: 'TRANSLATE_BATCH',
      requestId,
      profileId: this.settings.activeProfileId,
      pageTitle: document.title,
      contextHint: this.siteMatch?.rule.contextHint,
      targetLang: this.settings.targetLang,
      items: units.map((u) => ({ id: u.id, text: u.sourceText })),
    };

    try {
      this.port.postMessage(payload);
    } catch (err) {
      this.handleStreamEvent({
        type: 'BATCH_ERROR',
        requestId,
        error: err instanceof Error ? err.message : '后台连接已断开，请重试',
      });
    }
  }

  private handleStreamEvent(event: TranslateStreamEvent): void {
    switch (event.type) {
      case 'ITEM_DELTA':
        this.renderer.updateStreaming(event.itemId, event.text);
        break;
      case 'ITEM_DONE':
        this.pendingIds.delete(event.itemId);
        this.errorIds.delete(event.itemId);
        this.doneIds.add(event.itemId);
        this.renderer.markDone(event.itemId, event.text);
        this.syncCapsuleState();
        break;
      case 'ITEM_ERROR':
        this.pendingIds.delete(event.itemId);
        this.errorIds.add(event.itemId);
        this.lastError = event.error;
        this.renderer.markError(event.itemId, event.error);
        this.syncCapsuleState();
        break;
      case 'BATCH_DONE':
        this.requestItemIds.delete(event.requestId);
        this.syncCapsuleState();
        break;
      case 'BATCH_ERROR': {
        this.lastError = event.error;
        const ids = this.requestItemIds.get(event.requestId) ?? [];
        this.requestItemIds.delete(event.requestId);
        for (const id of ids) {
          if (this.doneIds.has(id)) continue;
          this.pendingIds.delete(id);
          this.errorIds.add(id);
          this.renderer.markError(id, event.error);
        }
        this.syncCapsuleState();
        break;
      }
      default:
        break;
    }
  }

  /**
   * 处理 SPA 页面切换（如 YouTube 从视频 A 切换到视频 B）：
   * - 若启用此域名自动翻译，自动清理旧节点译文并重新扫描新页面；
   * - 若为手动单页翻译，自动停止并清理复用节点上的旧译文，避免跨页残留。
   */
  private handlePossibleSpaNavigation(): boolean {
    if (!isExtensionContextValid()) {
      this.dispose();
      return true;
    }
    this.lastHref = location.href;
    const nextKey = getLogicalPageKey(location.href);
    if (nextKey === this.lastPageKey) {
      return false;
    }
    this.lastPageKey = nextKey;
    this.refreshSiteConfig();

    if (this.active) {
      if (this.siteMatch?.rule.autoTranslate) {
        this.retranslate();
      } else {
        this.stop();
      }
      return true;
    }

    this.syncCapsuleVisibility();
    return true;
  }

  private handleAsyncError(err: unknown): void {
    if (isContextInvalidatedError(err) || !isExtensionContextValid()) {
      this.handleInvalidatedContext(true);
    }
  }

  private handleInvalidatedContext(showStaleHint: boolean): void {
    this.dispose();
    if (showStaleHint) {
      this.capsule.markStale();
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;
    this.observer.stop();
    this.batcher?.clear();
    this.batcher = null;
    this.langMutationObserver?.disconnect();
    this.langMutationObserver = null;
    if (this.langCheckTimer) {
      clearTimeout(this.langCheckTimer);
      this.langCheckTimer = null;
    }
    this.unwatchSettings?.();
    this.unwatchSettings = null;
    window.removeEventListener('yt-navigate-finish', this.onSpaNavigate);
    window.removeEventListener('popstate', this.onSpaNavigate);
    if (this.port) {
      try {
        this.port.disconnect();
      } catch {
        // Ignore
      }
      this.port = null;
    }
  }
}

function getLogicalPageKey(href: string): string {
  try {
    const url = new URL(href);
    const host = url.hostname.toLowerCase();
    if (
      (host === 'youtube.com' || host.endsWith('.youtube.com')) &&
      url.pathname === '/watch'
    ) {
      return `${url.origin}/watch?v=${url.searchParams.get('v') ?? ''}`;
    }
    return `${url.origin}${url.pathname}${url.search}`;
  } catch {
    return href;
  }
}

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  main(ctx) {
    const translator = new PageTranslator();
    ctx.onInvalidated(() => {
      translator.dispose();
    });
    void translator.init().catch(() => {
      translator.dispose();
    });
  },
});
