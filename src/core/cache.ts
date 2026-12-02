/**
 * 轻量有界 LRU 译文缓存（常驻 Background Service Worker 内存）。
 * 反复切换“翻译/原文”或浏览相同段落时 0ms 瞬时返回，不重复消耗 Token。
 */
export class TranslationCache {
  private readonly map = new Map<string, string>();
  private readonly maxEntries: number;

  constructor(maxEntries = 4000) {
    this.maxEntries = maxEntries;
  }

  static buildKey(
    baseUrl: string,
    model: string,
    targetLang: string,
    sourceText: string,
  ): string {
    const normalized = sourceText.trim().replace(/\s+/g, ' ');
    return `${baseUrl.trim().toLowerCase()}|${model.trim()}|${targetLang.trim()}|${normalized.length}|${fnv1aHash(normalized)}`;
  }

  get(key: string): string | undefined {
    const value = this.map.get(key);
    if (value === undefined) return undefined;
    // Refresh recency
    this.map.delete(key);
    this.map.set(key, value);
    return value;
  }

  set(key: string, value: string): void {
    if (!value.trim()) return;
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
      }
    }
    this.map.set(key, value);
  }

  clear(): void {
    this.map.clear();
  }

  get size(): number {
    return this.map.size;
  }
}

function fnv1aHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}`;
}
