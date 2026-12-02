import { useEffect, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { getActiveProfile, getSettings, updateSettings } from '@/core/storage';
import type {
  DisplayMode,
  ExtensionSettings,
  PageTranslationStatus,
} from '@/core/types';

export function PopupApp() {
  const [settings, setSettings] = useState<ExtensionSettings | null>(null);
  const [tabId, setTabId] = useState<number | null>(null);
  const [status, setStatus] = useState<PageTranslationStatus | null>(null);
  const [unavailableReason, setUnavailableReason] = useState<string>('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadInitial();
  }, []);

  async function loadInitial() {
    const loadedSettings = await getSettings();
    setSettings(loadedSettings);

    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url) {
      setUnavailableReason('当前标签页无法运行网页翻译');
      return;
    }

    if (!/^https?:\/\//i.test(tab.url)) {
      setUnavailableReason('浏览器内置页面不支持注入翻译');
      return;
    }

    setTabId(tab.id);
    try {
      const pageStatus = (await browser.tabs.sendMessage(tab.id, {
        type: 'GET_PAGE_STATUS',
      })) as PageTranslationStatus;
      setStatus(pageStatus);
    } catch {
      setUnavailableReason('请先刷新当前页面以激活翻译脚本');
    }
  }

  async function handleToggle() {
    if (!tabId || busy) return;
    setBusy(true);
    try {
      const next = (await browser.tabs.sendMessage(tabId, {
        type: 'TOGGLE_TRANSLATE',
      })) as PageTranslationStatus;
      setStatus(next);
    } catch {
      setUnavailableReason('无法连接当前页面，请刷新后重试');
    } finally {
      setBusy(false);
    }
  }

  async function handleAutoTranslateChange(enabled: boolean) {
    if (!tabId) return;
    try {
      const next = (await browser.tabs.sendMessage(tabId, {
        type: 'SET_AUTO_TRANSLATE',
        enabled,
      })) as PageTranslationStatus;
      setStatus(next);
      setSettings(await getSettings());
    } catch {
      // Ignore if tab closed
    }
  }

  async function handleRestoreCapsule() {
    if (!tabId) return;
    try {
      const next = (await browser.tabs.sendMessage(tabId, {
        type: 'SET_CAPSULE_HIDDEN',
        hidden: false,
      })) as PageTranslationStatus;
      setStatus(next);
      setSettings(await getSettings());
    } catch {
      // Ignore if tab closed
    }
  }

  async function handleProfileChange(profileId: string) {
    const nextSettings = await updateSettings((curr) => ({
      ...curr,
      activeProfileId: profileId,
    }));
    setSettings(nextSettings);
  }

  async function handleDisplayModeChange(mode: DisplayMode) {
    const currentEffective =
      status?.displayMode ?? settings?.display.mode ?? 'bilingual';
    if (mode === currentEffective) return;

    if (tabId) {
      try {
        const next = (await browser.tabs.sendMessage(tabId, {
          type: 'TOGGLE_DISPLAY_MODE',
        })) as PageTranslationStatus;
        setStatus(next);
        setSettings(await getSettings());
        return;
      } catch {
        // Fallback to direct storage update
      }
    }

    const nextSettings = await updateSettings((curr) => ({
      ...curr,
      display: { ...curr.display, mode },
    }));
    setSettings(nextSettings);
  }

  function openOptions(query = '') {
    const url = browser.runtime.getURL(`/options.html${query}` as '/options.html');
    void browser.tabs.create({ url });
  }

  const activeProfile = settings ? getActiveProfile(settings) : null;
  const needsApiKey =
    activeProfile &&
    !activeProfile.apiKey.trim() &&
    !/localhost|127\.0\.0\.1|index-translate\.bilibili\.com/i.test(
      activeProfile.baseUrl,
    );

  const matchLabel = status?.matchedRuleName
    ? `规则: ${status.matchedRuleName}`
    : status?.matchedAdapterName
      ? `适配器: ${status.matchedAdapterName}`
      : '通用引擎';

  return (
    <div>
      <header class="popup-header">
        <div class="popup-brand">
          <img class="popup-logo" src="/icon/32.png" alt="TranslatePlug" />
          <span>TranslatePlug</span>
          <span class="muted" style="font-size: 11px; font-weight: 400;">v0.5.1</span>
        </div>
        <button class="btn btn-ghost btn-sm" onClick={() => openOptions()}>
          设置
        </button>
      </header>

      {unavailableReason ? (
        <div class="card muted" style="text-align: center; padding: 18px 12px;">
          {unavailableReason}
        </div>
      ) : (
        <>
          <button
            class={`btn popup-primary-btn ${status?.active ? 'btn-active' : 'btn-primary'}`}
            disabled={busy || !status}
            onClick={handleToggle}
          >
            <span>{status?.active ? '恢复原文' : '翻译当前网页'}</span>
            <span class="kbd">Alt+A</span>
          </button>

          {status?.active && (
            <div class="popup-status-bar">
              <span>
                已译 {status.translatedCount} 段
                {status.pendingCount > 0 ? ` · 进行中 ${status.pendingCount}` : ''}
                {status.errorCount > 0 ? ` · 失败 ${status.errorCount}` : ''}
              </span>
              <button
                class="popup-link"
                onClick={async () => {
                  if (!tabId) return;
                  const next = (await browser.tabs.sendMessage(tabId, {
                    type: 'RETRANSLATE_PAGE',
                  })) as PageTranslationStatus;
                  setStatus(next);
                }}
              >
                重译
              </button>
            </div>
          )}

          {needsApiKey && (
            <div class="popup-alert">
              当前模型 <strong>{activeProfile.name}</strong> 尚未填写 API Key。
              <button
                class="popup-link"
                style="margin-left: 6px; color: inherit; text-decoration: underline;"
                onClick={() => openOptions('?tab=models')}
              >
                去配置
              </button>
            </div>
          )}

          {status?.lastError && (
            <div class="popup-alert" title={status.lastError}>
              {status.lastError.slice(0, 100)}
            </div>
          )}

          <div class="card popup-section">
            <div class="popup-row">
              <span class="muted" style="white-space: nowrap;">排版模式</span>
              <div class="segmented" title="快捷键 Alt+S 快速切换">
                <button
                  type="button"
                  class={
                    (status?.displayMode ?? settings?.display.mode ?? 'bilingual') ===
                    'bilingual'
                      ? 'active'
                      : ''
                  }
                  onClick={() => void handleDisplayModeChange('bilingual')}
                >
                  双语对照
                </button>
                <button
                  type="button"
                  class={
                    (status?.displayMode ?? settings?.display.mode) ===
                    'translatedOnly'
                      ? 'active'
                      : ''
                  }
                  onClick={() => void handleDisplayModeChange('translatedOnly')}
                >
                  仅译文
                </button>
              </div>
            </div>

            <div class="popup-row">
              <div class="popup-row-label">
                <span>在此域名自动翻译</span>
                <span class="popup-host">{status?.hostname || '...'}</span>
              </div>
              <label class="switch">
                <input
                  type="checkbox"
                  checked={Boolean(status?.autoTranslate)}
                  onChange={(e) =>
                    handleAutoTranslateChange((e.currentTarget as HTMLInputElement).checked)
                  }
                />
                <span class="switch-track" />
              </label>
            </div>

            {status?.capsuleHiddenOnSite && (
              <div class="popup-row">
                <span class="muted">此站已隐藏侧边微标</span>
                <button class="popup-link" onClick={() => void handleRestoreCapsule()}>
                  恢复显示
                </button>
              </div>
            )}

            {settings && (
              <div class="popup-row">
                <span class="muted" style="white-space: nowrap;">模型</span>
                <select
                  class="select"
                  style="max-width: 190px; padding: 5px 8px;"
                  value={settings.activeProfileId}
                  onChange={(e) =>
                    handleProfileChange((e.currentTarget as HTMLSelectElement).value)
                  }
                >
                  {settings.profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <footer class="popup-footer">
            <span class="badge badge-muted">{matchLabel}</span>
            {status?.hostname && (
              <button
                class="popup-link"
                onClick={() =>
                  openOptions(`?tab=sites&newRuleHost=${encodeURIComponent(status.hostname)}`)
                }
              >
                为此站点定制规则 →
              </button>
            )}
          </footer>
        </>
      )}
    </div>
  );
}
