import { browser } from 'wxt/browser';
import type { ModelProfile } from './types';

export const ORIGIN_RULE_ID_BASE = 20001;
export const ORIGIN_RULE_ID_MAX = 20999;

export interface DnrModifyHeaderRule {
  id: number;
  priority: number;
  action: {
    type: 'modifyHeaders';
    requestHeaders: Array<{
      header: string;
      operation: 'remove';
    }>;
  };
  condition: {
    urlFilter: string;
    initiatorDomains: string[];
    resourceTypes: Array<'xmlhttprequest'>;
  };
}

export interface DnrApiLike {
  getDynamicRules(): Promise<Array<{ id: number }>>;
  updateDynamicRules(options: {
    removeRuleIds?: number[];
    addRules?: DnrModifyHeaderRule[];
  }): Promise<void>;
}

/**
 * 从 URL 列表中提取去重后的标准 HTTP(S) Origin（例如 "https://index-translate.bilibili.com"）。
 */
export function extractApiOrigins(urls: string[]): string[] {
  const origins = new Set<string>();
  for (const raw of urls) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        origins.add(parsed.origin.toLowerCase());
      }
    } catch {
      // Ignore incomplete URLs while user is editing
    }
  }
  return Array.from(origins).sort();
}

/**
 * 为指定 API Origin 列表构建仅对本扩展自身请求生效的 Origin 请求头移除规则。
 */
export function buildOriginRemovalRules(
  origins: string[],
  extensionId: string,
): DnrModifyHeaderRule[] {
  if (!extensionId) return [];
  return origins.slice(0, ORIGIN_RULE_ID_MAX - ORIGIN_RULE_ID_BASE).map((origin, idx) => ({
    id: ORIGIN_RULE_ID_BASE + idx,
    priority: 1,
    action: {
      type: 'modifyHeaders',
      requestHeaders: [
        {
          header: 'Origin',
          operation: 'remove',
        },
      ],
    },
    condition: {
      urlFilter: `|${origin}/`,
      initiatorDomains: [extensionId],
      resourceTypes: ['xmlhttprequest'],
    },
  }));
}

function getDnrApi(): DnrApiLike | null {
  const g = globalThis as {
    chrome?: { declarativeNetRequest?: DnrApiLike };
  };
  if (g.chrome?.declarativeNetRequest) {
    return g.chrome.declarativeNetRequest;
  }
  const b = browser as unknown as { declarativeNetRequest?: DnrApiLike };
  return b.declarativeNetRequest ?? null;
}

function getExtensionId(): string {
  const g = globalThis as { chrome?: { runtime?: { id?: string } } };
  return g.chrome?.runtime?.id || browser.runtime?.id || '';
}

/**
 * 动态同步已配置模型的 Origin 请求头剥离规则：
 * - 新增或修改模型域名时自动注册；删除模型时自动清理旧规则；
 * - 内存缓存当前规则签名，常规翻译批次零额外 IPC 开销。
 */
export class OriginRuleManager {
  private profileUrls: string[] = [];
  private syncedSignature = '';
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly dnrProvider: () => DnrApiLike | null = getDnrApi,
    private readonly extIdProvider: () => string = getExtensionId,
  ) {}

  async syncProfiles(profiles: ModelProfile[]): Promise<void> {
    this.profileUrls = profiles.map((p) => p.baseUrl);
    await this.applyUrls(this.profileUrls);
  }

  async ensureForUrls(extraUrls: string[]): Promise<void> {
    await this.applyUrls([...this.profileUrls, ...extraUrls]);
  }

  private applyUrls(urls: string[]): Promise<void> {
    const origins = extractApiOrigins(urls);
    const extId = this.extIdProvider();
    const nextSig = `${extId}::${origins.join('|')}`;

    if (this.syncedSignature === nextSig && this.syncedSignature !== '') {
      return this.queue;
    }

    this.queue = this.queue
      .catch(() => {})
      .then(async () => {
        const dnr = this.dnrProvider();
        if (!dnr || !extId) return;

        const existing = await dnr.getDynamicRules();
        const removeRuleIds = existing
          .filter(
            (r) => r.id >= ORIGIN_RULE_ID_BASE && r.id <= ORIGIN_RULE_ID_MAX,
          )
          .map((r) => r.id);

        const addRules = buildOriginRemovalRules(origins, extId);
        await dnr.updateDynamicRules({
          removeRuleIds,
          addRules,
        });
        this.syncedSignature = nextSig;
      })
      .catch(() => {
        // Never block translation if browser lacks DNR modifyHeaders support
      });

    return this.queue;
  }
}
