import { defineBackground } from 'wxt/utils/define-background';
import { browser } from 'wxt/browser';
import { TranslationCache } from '@/core/cache';
import { fetchAvailableModels, streamTranslateBatch } from '@/core/llm-client';
import { OriginRuleManager } from '@/core/origin-rules';
import { getActiveProfile, getSettings, onSettingsChange } from '@/core/storage';
import type {
  BackgroundMessage,
  FetchModelsResult,
  ModelProfile,
  TestProfileResult,
  TranslateBatchRequest,
  TranslateStreamEvent,
} from '@/core/types';

class ConcurrencyLimiter {
  private active = 0;
  private queue: Array<() => void> = [];

  async run<T>(limit: number, signal: AbortSignal, fn: () => Promise<T>): Promise<T> {
    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const safeLimit = Math.max(1, Math.min(8, limit));
    if (this.active >= safeLimit) {
      await new Promise<void>((resolve, reject) => {
        const onAbort = () => {
          const idx = this.queue.indexOf(entry);
          if (idx !== -1) this.queue.splice(idx, 1);
          reject(new DOMException('Aborted', 'AbortError'));
        };
        const entry = () => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        };
        signal.addEventListener('abort', onAbort, { once: true });
        this.queue.push(entry);
      });
    }

    if (signal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      const next = this.queue.shift();
      if (next) next();
    }
  }
}

export default defineBackground(() => {
  const cache = new TranslationCache(4000);
  const limiter = new ConcurrencyLimiter();
  const originRules = new OriginRuleManager();

  // Sync dynamic Origin removal rules for configured model endpoints on startup and settings updates
  void getSettings().then((s) => originRules.syncProfiles(s.profiles));
  onSettingsChange((nextSettings) => {
    void originRules.syncProfiles(nextSettings.profiles);
  });

  // Keyboard shortcuts -> toggle translation (Alt+A) or display mode (Alt+S)
  browser.commands.onCommand.addListener(async (command) => {
    if (command !== 'toggle-translate' && command !== 'toggle-display-mode') {
      return;
    }
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    try {
      await browser.tabs.sendMessage(tab.id, {
        type:
          command === 'toggle-translate'
            ? 'TOGGLE_TRANSLATE'
            : 'TOGGLE_DISPLAY_MODE',
      });
    } catch {
      // Page might be chrome:// or restricted URL where content script cannot run
    }
  });

  // One-shot control messages from Options / Popup
  browser.runtime.onMessage.addListener((rawMessage: unknown) => {
    const message = rawMessage as BackgroundMessage | undefined;
    if (!message || typeof message !== 'object') return;

    if (message.type === 'TEST_PROFILE') {
      return handleTestProfile(message.profile, message.targetLang);
    }
    if (message.type === 'FETCH_MODELS') {
      return handleFetchModels(message.baseUrl, message.apiKey);
    }
    if (message.type === 'CLEAR_CACHE') {
      cache.clear();
      return Promise.resolve({ ok: true, size: 0 });
    }
    if (message.type === 'GET_CACHE_STATS') {
      return Promise.resolve({ size: cache.size });
    }
    return undefined;
  });

  // Streaming batch translation port from Content Scripts
  browser.runtime.onConnect.addListener((port) => {
    if (port.name !== 'tp-translate-stream') return;

    let disconnected = false;
    const portController = new AbortController();

    const safePost = (event: TranslateStreamEvent) => {
      if (disconnected) return;
      try {
        port.postMessage(event);
      } catch {
        disconnected = true;
        portController.abort();
      }
    };

    port.onDisconnect.addListener(() => {
      disconnected = true;
      portController.abort();
    });

    port.onMessage.addListener((rawMsg: unknown) => {
      const req = rawMsg as TranslateBatchRequest | undefined;
      if (!req || req.type !== 'TRANSLATE_BATCH') return;

      void processBatchRequest(req, portController.signal, safePost);
    });
  });

  async function processBatchRequest(
    req: TranslateBatchRequest,
    signal: AbortSignal,
    emit: (event: TranslateStreamEvent) => void,
  ): Promise<void> {
    try {
      const settings = await getSettings();
      const profile = getActiveProfile(settings, req.profileId);

      if (!profile.baseUrl.trim() || !profile.model.trim()) {
        emit({
          type: 'BATCH_ERROR',
          requestId: req.requestId,
          error: '尚未完成模型配置，请先在插件设置页填写 Base URL、API Key 与模型名称',
        });
        return;
      }

      const targetLang = req.targetLang || settings.targetLang;
      const uncached: Array<{ id: string; text: string; cacheKey: string }> = [];

      for (const item of req.items) {
        const cacheKey = TranslationCache.buildKey(
          profile.baseUrl,
          profile.model,
          targetLang,
          item.text,
        );
        const hit = cache.get(cacheKey);
        if (hit !== undefined) {
          emit({
            type: 'ITEM_DONE',
            requestId: req.requestId,
            itemId: item.id,
            text: hit,
            cached: true,
          });
        } else {
          uncached.push({ ...item, cacheKey });
        }
      }

      if (uncached.length === 0) {
        emit({ type: 'BATCH_DONE', requestId: req.requestId });
        return;
      }

      const cacheKeyById = new Map(uncached.map((u) => [u.id, u.cacheKey]));
      await originRules.ensureForUrls([profile.baseUrl]);

      const completed = await limiter.run(profile.maxConcurrency, signal, () =>
        streamTranslateBatch({
          profile,
          targetLang,
          items: uncached.map(({ id, text }) => ({ id, text })),
          pageTitle: req.pageTitle,
          contextHint: req.contextHint,
          signal,
          onItemDelta: (itemId, text) => {
            emit({
              type: 'ITEM_DELTA',
              requestId: req.requestId,
              itemId,
              text,
            });
          },
          onItemComplete: (itemId, text) => {
            const key = cacheKeyById.get(itemId);
            if (key) cache.set(key, text);
            emit({
              type: 'ITEM_DONE',
              requestId: req.requestId,
              itemId,
              text,
              cached: false,
            });
          },
        }),
      );

      // Single-item fallback if model omitted any [[N]] markers in a batch
      const missing = uncached.filter((u) => !completed.has(u.id));
      for (const item of missing) {
        if (signal.aborted) break;
        try {
          const singleDone = await limiter.run(profile.maxConcurrency, signal, () =>
            streamTranslateBatch({
              profile,
              targetLang,
              items: [{ id: item.id, text: item.text }],
              pageTitle: req.pageTitle,
              contextHint: req.contextHint,
              signal,
              onItemDelta: (itemId, text) => {
                emit({
                  type: 'ITEM_DELTA',
                  requestId: req.requestId,
                  itemId,
                  text,
                });
              },
              onItemComplete: (itemId, text) => {
                cache.set(item.cacheKey, text);
                emit({
                  type: 'ITEM_DONE',
                  requestId: req.requestId,
                  itemId,
                  text,
                  cached: false,
                });
              },
            }),
          );
          if (!singleDone.has(item.id)) {
            emit({
              type: 'ITEM_ERROR',
              requestId: req.requestId,
              itemId: item.id,
              error: '模型返回空内容',
            });
          }
        } catch (err) {
          if (signal.aborted) break;
          emit({
            type: 'ITEM_ERROR',
            requestId: req.requestId,
            itemId: item.id,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }

      emit({ type: 'BATCH_DONE', requestId: req.requestId });
    } catch (err) {
      if (signal.aborted) return;
      emit({
        type: 'BATCH_ERROR',
        requestId: req.requestId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  async function handleTestProfile(
    profile: ModelProfile,
    targetLang: string,
  ): Promise<TestProfileResult> {
    const start = performance.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      await originRules.ensureForUrls([profile.baseUrl]);
      let sample = '';
      await streamTranslateBatch({
        profile,
        targetLang: targetLang || '简体中文',
        items: [{ id: 'test-1', text: 'TranslatePlug is ready for bilingual reading.' }],
        signal: controller.signal,
        onItemDelta: () => {},
        onItemComplete: (_, text) => {
          sample = text;
        },
      });
      if (!sample) {
        return { ok: false, error: '接口返回成功但未包含译文内容' };
      }
      return {
        ok: true,
        sample,
        latencyMs: Math.round(performance.now() - start),
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  async function handleFetchModels(
    baseUrl: string,
    apiKey: string,
  ): Promise<FetchModelsResult> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      await originRules.ensureForUrls([baseUrl]);
      const models = await fetchAvailableModels(
        baseUrl,
        apiKey,
        controller.signal,
      );
      if (models.length === 0) {
        return {
          ok: false,
          error: '接口返回成功，但未解析到可用模型列表，可手动输入模型名称',
        };
      }
      return { ok: true, models };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      clearTimeout(timeout);
    }
  }
});
