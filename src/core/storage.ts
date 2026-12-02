import { browser } from 'wxt/browser';
import type {
  DisplayStyle,
  ExtensionSettings,
  ModelProfile,
  SiteRule,
  SubtitleSettings,
} from './types';

export const STORAGE_KEY = 'translateplug_settings_v1';

export const DEFAULT_DISPLAY_STYLE: DisplayStyle = {
  mode: 'bilingual',
  theme: 'quote',
  fontScale: 0.94,
  opacity: 0.88,
  marginTop: 0.35,
  customCss: '',
};

export const DEFAULT_SUBTITLE_SETTINGS: SubtitleSettings = {
  mode: 'bilingual',
  preferHumanTargetTrack: true,
  lookaheadSeconds: 105,
  fontScale: 1,
  bottomPercent: 10,
  backgroundOpacity: 0.72,
};

export const DEFAULT_PRIMARY_PROFILE: ModelProfile = {
  id: 'deepseek-default',
  name: 'DeepSeek Chat',
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  temperature: 0.2,
  maxConcurrency: 3,
  batchMaxItems: 8,
  batchMaxChars: 1200,
  systemPrompt: '',
};

export const DEFAULT_PROFILES: ModelProfile[] = [
  DEFAULT_PRIMARY_PROFILE,
  {
    id: 'ollama-local',
    name: '本地 Ollama',
    baseUrl: 'http://localhost:11434/v1',
    apiKey: 'ollama',
    model: 'qwen2.5:7b',
    temperature: 0.2,
    maxConcurrency: 2,
    batchMaxItems: 6,
    batchMaxChars: 900,
    systemPrompt: '',
  },
];

export const DEFAULT_SETTINGS: ExtensionSettings = {
  targetLang: '简体中文',
  activeProfileId: DEFAULT_PRIMARY_PROFILE.id,
  profiles: DEFAULT_PROFILES,
  autoTranslateDomains: [],
  siteRules: [],
  disabledAdapterIds: [],
  display: DEFAULT_DISPLAY_STYLE,
  subtitle: DEFAULT_SUBTITLE_SETTINGS,
  capsuleMode: 'smart',
  capsuleTopPercent: 62,
  hiddenCapsuleDomains: [],
  preserveInlineCode: true,
  skipTargetLang: true,
};

export function createEmptyProfile(index = 1): ModelProfile {
  return {
    id: `profile-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: `自定义模型 ${index}`,
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini',
    temperature: 0.2,
    maxConcurrency: 3,
    batchMaxItems: 8,
    batchMaxChars: 1200,
    systemPrompt: '',
  };
}

export function createEmptySiteRule(match = ''): SiteRule {
  return {
    id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: match ? `${match} 规则` : '新站点规则',
    match,
    enabled: true,
    autoTranslate: false,
    selectors: [],
    excludeSelectors: [],
    splitBr: false,
    insertMode: 'append',
    displayMode: 'inherit',
    extraCss: '',
    contextHint: '',
  };
}

export function mergeSettings(
  raw: Partial<ExtensionSettings> | undefined | null,
): ExtensionSettings {
  if (!raw || typeof raw !== 'object') {
    return structuredClone(DEFAULT_SETTINGS);
  }

  const profiles =
    Array.isArray(raw.profiles) && raw.profiles.length > 0
      ? raw.profiles.map((p) => ({
          ...DEFAULT_PRIMARY_PROFILE,
          ...p,
          maxConcurrency: clampInt(p.maxConcurrency, 1, 8, 3),
          batchMaxItems: clampInt(p.batchMaxItems, 1, 20, 8),
          batchMaxChars: clampInt(p.batchMaxChars, 200, 6000, 1200),
          temperature: clampFloat(p.temperature, 0, 1.5, 0.2),
        }))
      : structuredClone(DEFAULT_PROFILES);

  const activeExists = profiles.some((p) => p.id === raw.activeProfileId);
  const activeProfileId = activeExists
    ? (raw.activeProfileId as string)
    : (profiles[0]?.id ?? DEFAULT_PRIMARY_PROFILE.id);

  return {
    targetLang:
      typeof raw.targetLang === 'string' && raw.targetLang.trim()
        ? raw.targetLang.trim()
        : DEFAULT_SETTINGS.targetLang,
    activeProfileId,
    profiles,
    autoTranslateDomains: Array.isArray(raw.autoTranslateDomains)
      ? Array.from(
          new Set(
            raw.autoTranslateDomains
              .map((d) => String(d).trim().toLowerCase())
              .filter(Boolean),
          ),
        )
      : [],
    siteRules: Array.isArray(raw.siteRules) ? raw.siteRules : [],
    disabledAdapterIds: Array.isArray(raw.disabledAdapterIds)
      ? raw.disabledAdapterIds
      : [],
    display: {
      ...DEFAULT_DISPLAY_STYLE,
      ...(raw.display ?? {}),
      mode:
        raw.display?.mode === 'translatedOnly' ? 'translatedOnly' : 'bilingual',
      fontScale: clampFloat(raw.display?.fontScale, 0.75, 1.25, 0.94),
      opacity: clampFloat(raw.display?.opacity, 0.4, 1, 0.88),
      marginTop: clampFloat(raw.display?.marginTop, 0, 1.5, 0.35),
      customCss:
        typeof raw.display?.customCss === 'string' ? raw.display.customCss : '',
    },
    subtitle: {
      ...DEFAULT_SUBTITLE_SETTINGS,
      ...(raw.subtitle ?? {}),
      mode:
        raw.subtitle?.mode === 'translatedOnly' ? 'translatedOnly' : 'bilingual',
      preferHumanTargetTrack:
        typeof raw.subtitle?.preferHumanTargetTrack === 'boolean'
          ? raw.subtitle.preferHumanTargetTrack
          : true,
      lookaheadSeconds: clampInt(raw.subtitle?.lookaheadSeconds, 45, 300, 105),
      fontScale: clampFloat(raw.subtitle?.fontScale, 0.7, 1.5, 1),
      bottomPercent: clampFloat(raw.subtitle?.bottomPercent, 4, 82, 10),
      backgroundOpacity: clampFloat(raw.subtitle?.backgroundOpacity, 0, 0.95, 0.72),
    },
    capsuleMode:
      raw.capsuleMode === 'smart' ||
      raw.capsuleMode === 'always' ||
      raw.capsuleMode === 'off'
        ? raw.capsuleMode
        : 'smart',
    capsuleTopPercent: clampFloat(raw.capsuleTopPercent, 8, 92, 62),
    hiddenCapsuleDomains: Array.isArray(raw.hiddenCapsuleDomains)
      ? Array.from(
          new Set(
            raw.hiddenCapsuleDomains
              .map((d) => String(d).trim().toLowerCase())
              .filter(Boolean),
          ),
        )
      : [],
    preserveInlineCode:
      typeof raw.preserveInlineCode === 'boolean'
        ? raw.preserveInlineCode
        : true,
    skipTargetLang:
      typeof raw.skipTargetLang === 'boolean' ? raw.skipTargetLang : true,
  };
}

export function getActiveProfile(
  settings: ExtensionSettings,
  overrideProfileId?: string,
): ModelProfile {
  const id = overrideProfileId || settings.activeProfileId;
  return (
    settings.profiles.find((p) => p.id === id) ??
    settings.profiles[0] ??
    DEFAULT_PRIMARY_PROFILE
  );
}

/**
 * 检测当前内容脚本所属的扩展上下文是否仍然有效。
 * 当用户在浏览器扩展管理页重载/更新插件后，未刷新的旧标签页中 chrome.runtime.id 会变为 undefined。
 */
export function isExtensionContextValid(): boolean {
  try {
    const g = globalThis as { chrome?: { runtime?: { id?: string } } };
    if (g.chrome && 'runtime' in g.chrome) {
      return Boolean(g.chrome.runtime?.id);
    }
    return Boolean(browser.runtime?.id ?? true);
  } catch {
    return false;
  }
}

export function isContextInvalidatedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /Extension context invalidated|context invalidated/i.test(msg);
}

export async function getSettings(): Promise<ExtensionSettings> {
  if (!isExtensionContextValid()) {
    return structuredClone(DEFAULT_SETTINGS);
  }
  try {
    const result = await browser.storage.local.get(STORAGE_KEY);
    return mergeSettings(
      result[STORAGE_KEY] as Partial<ExtensionSettings> | undefined,
    );
  } catch (err) {
    if (isContextInvalidatedError(err)) {
      return structuredClone(DEFAULT_SETTINGS);
    }
    throw err;
  }
}

export async function saveSettings(
  settings: ExtensionSettings,
): Promise<ExtensionSettings> {
  const normalized = mergeSettings(settings);
  if (!isExtensionContextValid()) {
    return normalized;
  }
  try {
    await browser.storage.local.set({ [STORAGE_KEY]: normalized });
  } catch (err) {
    if (!isContextInvalidatedError(err)) {
      throw err;
    }
  }
  return normalized;
}

export async function updateSettings(
  updater: (current: ExtensionSettings) => ExtensionSettings,
): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next = updater(current);
  return saveSettings(next);
}

export function onSettingsChange(
  listener: (settings: ExtensionSettings) => void,
): () => void {
  if (!isExtensionContextValid()) {
    return () => {};
  }
  const handler = (
    changes: Record<string, { newValue?: unknown }>,
    areaName: string,
  ) => {
    if (!isExtensionContextValid()) return;
    if (areaName !== 'local') return;
    const change = changes[STORAGE_KEY];
    if (!change) return;
    listener(
      mergeSettings(change.newValue as Partial<ExtensionSettings> | undefined),
    );
  };
  try {
    browser.storage.onChanged.addListener(handler);
  } catch {
    return () => {};
  }
  return () => {
    try {
      browser.storage.onChanged.removeListener(handler);
    } catch {
      // Ignore if extension context was already invalidated
    }
  };
}

function clampInt(
  val: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function clampFloat(
  val: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}
