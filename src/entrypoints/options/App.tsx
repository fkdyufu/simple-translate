import { useEffect, useMemo, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { BUILTIN_ADAPTERS } from '@/adapters';
import {
  createEmptyProfile,
  createEmptySiteRule,
  getSettings,
  saveSettings,
} from '@/core/storage';
import type {
  CapsuleMode,
  DisplayMode,
  DisplayTheme,
  ExtensionSettings,
  FetchModelsResult,
  InsertMode,
  ModelProfile,
  SiteDisplayMode,
  SiteRule,
  TestProfileResult,
} from '@/core/types';

type TabKey = 'models' | 'sites' | 'display';

const MODEL_PRESETS: Array<{ label: string; baseUrl: string; model: string }> = [
  { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  {
    label: 'Gemini (OpenAI 兼容)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
  },
  {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'google/gemini-2.5-flash',
  },
  { label: '本地 Ollama', baseUrl: 'http://localhost:11434/v1', model: 'qwen2.5:7b' },
];

const TARGET_LANG_OPTIONS = ['简体中文', '繁體中文', 'English', '日本語', '한국어'];

const THEME_OPTIONS: Array<{ value: DisplayTheme; label: string }> = [
  { value: 'quote', label: '左侧引线' },
  { value: 'subtle', label: '极简柔和' },
  { value: 'underline', label: '虚线下划线' },
  { value: 'accent', label: '淡色卡片' },
];

export function OptionsApp() {
  const [settings, setSettings] = useState<ExtensionSettings | null>(null);
  const [tab, setTab] = useState<TabKey>('models');
  const [selectedProfileId, setSelectedProfileId] = useState<string>('');
  const [selectedRuleId, setSelectedRuleId] = useState<string>('');
  const [showKey, setShowKey] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestProfileResult | null>(null);
  const [modelsByProfile, setModelsByProfile] = useState<Record<string, string[]>>({});
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelsStatus, setModelsStatus] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [modelDropdownOpen, setModelDropdownOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState('');
  const [cacheSize, setCacheSize] = useState<number>(0);
  const [importError, setImportError] = useState<string>('');

  useEffect(() => {
    void init();
  }, []);

  useEffect(() => {
    if (!modelDropdownOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('.model-picker-wrap')) return;
      setModelDropdownOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModelDropdownOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [modelDropdownOpen]);

  async function init() {
    const loaded = await getSettings();
    const params = new URLSearchParams(location.search);
    const paramTab = params.get('tab') as TabKey | null;
    const newRuleHost = params.get('newRuleHost');

    let nextSettings = loaded;
    let initialRuleId = loaded.siteRules[0]?.id ?? '';

    if (paramTab === 'models' || paramTab === 'sites' || paramTab === 'display') {
      setTab(paramTab);
    }

    if (newRuleHost) {
      setTab('sites');
      const existing = loaded.siteRules.find(
        (r) => r.match.trim().toLowerCase() === newRuleHost.trim().toLowerCase(),
      );
      if (existing) {
        initialRuleId = existing.id;
      } else {
        const created = createEmptySiteRule(newRuleHost.trim());
        nextSettings = await saveSettings({
          ...loaded,
          siteRules: [created, ...loaded.siteRules],
        });
        initialRuleId = created.id;
      }
    }

    setSettings(nextSettings);
    setSelectedProfileId(nextSettings.activeProfileId);
    setSelectedRuleId(initialRuleId);
    void refreshCacheStats();
  }

  async function refreshCacheStats() {
    try {
      const stats = (await browser.runtime.sendMessage({
        type: 'GET_CACHE_STATS',
      })) as { size?: number } | undefined;
      if (typeof stats?.size === 'number') {
        setCacheSize(stats.size);
      }
    } catch {
      // Ignore
    }
  }

  async function commit(next: ExtensionSettings) {
    const saved = await saveSettings(next);
    setSettings(saved);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1400);
  }

  const activeEditProfile = useMemo(
    () =>
      settings?.profiles.find((p) => p.id === selectedProfileId) ??
      settings?.profiles[0] ??
      null,
    [settings, selectedProfileId],
  );

  const activeEditRule = useMemo(
    () =>
      settings?.siteRules.find((r) => r.id === selectedRuleId) ??
      settings?.siteRules[0] ??
      null,
    [settings, selectedRuleId],
  );

  if (!settings) {
    return <div class="opt-shell muted">加载设置中...</div>;
  }

  function updateProfileField<K extends keyof ModelProfile>(
    profileId: string,
    key: K,
    value: ModelProfile[K],
  ) {
    if (!settings) return;
    setTestResult(null);
    const profiles = settings.profiles.map((p) =>
      p.id === profileId ? { ...p, [key]: value } : p,
    );
    void commit({ ...settings, profiles });
  }

  function addProfile() {
    if (!settings) return;
    const created = createEmptyProfile(settings.profiles.length + 1);
    setSelectedProfileId(created.id);
    setTestResult(null);
    void commit({
      ...settings,
      profiles: [...settings.profiles, created],
    });
  }

  function deleteProfile(profileId: string) {
    if (!settings || settings.profiles.length <= 1) return;
    const profiles = settings.profiles.filter((p) => p.id !== profileId);
    const first = profiles[0];
    if (!first) return;
    const nextActive =
      settings.activeProfileId === profileId
        ? first.id
        : settings.activeProfileId;
    setSelectedProfileId(first.id);
    setTestResult(null);
    void commit({ ...settings, profiles, activeProfileId: nextActive });
  }

  async function testProfile(profile: ModelProfile) {
    if (!settings) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = (await browser.runtime.sendMessage({
        type: 'TEST_PROFILE',
        profile,
        targetLang: settings.targetLang,
      })) as TestProfileResult;
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  }

  async function fetchModelsForProfile(profile: ModelProfile) {
    if (!profile.baseUrl.trim()) {
      setModelsStatus({ ok: false, text: '请先填写 Base URL' });
      return;
    }
    setFetchingModels(true);
    setModelsStatus(null);
    try {
      const res = (await browser.runtime.sendMessage({
        type: 'FETCH_MODELS',
        baseUrl: profile.baseUrl,
        apiKey: profile.apiKey,
      })) as FetchModelsResult;

      if (!res.ok || !res.models) {
        setModelsStatus({ ok: false, text: res.error ?? '拉取模型列表失败' });
        return;
      }

      setModelsByProfile((prev) => ({ ...prev, [profile.id]: res.models! }));
      setModelSearch('');
      setModelDropdownOpen(true);
      setModelsStatus({
        ok: true,
        text: `已获取 ${res.models.length} 个可用模型`,
      });
    } catch (err) {
      setModelsStatus({
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setFetchingModels(false);
    }
  }

  function updateRuleField<K extends keyof SiteRule>(
    ruleId: string,
    key: K,
    value: SiteRule[K],
  ) {
    if (!settings) return;
    const siteRules = settings.siteRules.map((r) =>
      r.id === ruleId ? { ...r, [key]: value } : r,
    );
    void commit({ ...settings, siteRules });
  }

  function addSiteRule() {
    if (!settings) return;
    const created = createEmptySiteRule('');
    setSelectedRuleId(created.id);
    void commit({ ...settings, siteRules: [created, ...settings.siteRules] });
  }

  function deleteSiteRule(ruleId: string) {
    if (!settings) return;
    const siteRules = settings.siteRules.filter((r) => r.id !== ruleId);
    setSelectedRuleId(siteRules[0]?.id ?? '');
    void commit({ ...settings, siteRules });
  }

  function exportRulesJson() {
    if (!settings) return;
    const blob = new Blob([JSON.stringify(settings.siteRules, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'translateplug-site-rules.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  function importRulesJson(file: File | null) {
    if (!file || !settings) return;
    setImportError('');
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!Array.isArray(parsed)) {
          throw new Error('JSON 顶层必须是规则数组');
        }
        const imported: SiteRule[] = parsed
          .filter((r) => r && typeof r.match === 'string')
          .map((r) => ({
            ...createEmptySiteRule(r.match),
            ...r,
            id: typeof r.id === 'string' && r.id ? r.id : createEmptySiteRule().id,
            enabled: typeof r.enabled === 'boolean' ? r.enabled : true,
          }));
        const existingById = new Map(settings.siteRules.map((r) => [r.id, r]));
        for (const item of imported) {
          existingById.set(item.id, item);
        }
        const merged = Array.from(existingById.values());
        setSelectedRuleId(merged[0]?.id ?? '');
        void commit({ ...settings, siteRules: merged });
      } catch (err) {
        setImportError(err instanceof Error ? err.message : 'JSON 解析失败');
      }
    };
    reader.readAsText(file);
  }

  function toggleAdapter(adapterId: string, enabled: boolean) {
    if (!settings) return;
    const nextDisabled = enabled
      ? settings.disabledAdapterIds.filter((id) => id !== adapterId)
      : Array.from(new Set([...settings.disabledAdapterIds, adapterId]));
    void commit({ ...settings, disabledAdapterIds: nextDisabled });
  }

  function removeAutoDomain(domain: string) {
    if (!settings) return;
    void commit({
      ...settings,
      autoTranslateDomains: settings.autoTranslateDomains.filter((d) => d !== domain),
    });
  }

  function removeHiddenCapsuleDomain(domain: string) {
    if (!settings) return;
    void commit({
      ...settings,
      hiddenCapsuleDomains: settings.hiddenCapsuleDomains.filter((d) => d !== domain),
    });
  }

  async function clearCache() {
    await browser.runtime.sendMessage({ type: 'CLEAR_CACHE' });
    setCacheSize(0);
  }

  return (
    <div class="opt-shell">
      <header class="opt-header">
        <div class="opt-title-group">
          <img class="opt-logo" src="/icon/48.png" alt="TranslatePlug" />
          <div>
            <h1 class="opt-title">
              TranslatePlug{' '}
              <span class="muted" style="font-size: 12px; font-weight: 400;">
                v0.5.1
              </span>
            </h1>
            <div class="opt-subtitle">极简网页与视频字幕翻译 · 支持双语与仅译文 · 站点深度适配</div>
          </div>
        </div>

        <div class="opt-header-right">
          <span class={`opt-saved ${savedNotice ? 'visible' : ''}`}>✓ 已保存</span>
          <select
            class="select"
            style="width: auto;"
            aria-label="目标语言"
            value={settings.targetLang}
            onChange={(e) =>
              void commit({
                ...settings,
                targetLang: (e.currentTarget as HTMLSelectElement).value,
              })
            }
          >
            {TARGET_LANG_OPTIONS.map((lang) => (
              <option key={lang} value={lang}>
                译为：{lang}
              </option>
            ))}
          </select>
        </div>
      </header>

      <nav class="opt-tabs">
        <button
          class={`opt-tab ${tab === 'models' ? 'active' : ''}`}
          onClick={() => setTab('models')}
        >
          模型接口
        </button>
        <button
          class={`opt-tab ${tab === 'sites' ? 'active' : ''}`}
          onClick={() => setTab('sites')}
        >
          网站适配规则
        </button>
        <button
          class={`opt-tab ${tab === 'display' ? 'active' : ''}`}
          onClick={() => setTab('display')}
        >
          显示与行为
        </button>
      </nav>

      {tab === 'models' && (
        <div class="opt-split">
          <aside class="opt-list">
            {settings.profiles.map((p) => (
              <button
                key={p.id}
                class={`opt-list-item ${activeEditProfile?.id === p.id ? 'selected' : ''}`}
                onClick={() => {
                  setSelectedProfileId(p.id);
                  setTestResult(null);
                  setModelsStatus(null);
                  setModelDropdownOpen(false);
                }}
              >
                <div class="opt-list-item-top">
                  <span>{p.name || '未命名配置'}</span>
                  {settings.activeProfileId === p.id && <span class="badge">当前</span>}
                </div>
                <span class="opt-list-item-sub">{p.model}</span>
              </button>
            ))}
            <button class="btn" style="margin-top: 4px;" onClick={addProfile}>
              + 新增模型配置
            </button>
          </aside>

          {activeEditProfile && (
            <section class="card opt-form">
              <div class="field">
                <label>快速填充常见兼容接口</label>
                <div class="preset-row">
                  {MODEL_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      class="btn btn-sm"
                      onClick={() => {
                        const profiles = settings.profiles.map((p) =>
                          p.id === activeEditProfile.id
                            ? {
                                ...p,
                                name: preset.label,
                                baseUrl: preset.baseUrl,
                                model: preset.model,
                              }
                            : p,
                        );
                        setTestResult(null);
                        void commit({ ...settings, profiles });
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div class="opt-grid-2">
                <div class="field">
                  <label>配置名称</label>
                  <input
                    class="input"
                    value={activeEditProfile.name}
                    onInput={(e) =>
                      updateProfileField(
                        activeEditProfile.id,
                        'name',
                        (e.currentTarget as HTMLInputElement).value,
                      )
                    }
                  />
                </div>
                <div class="field">
                  <label>Base URL（OpenAI 兼容接口地址）</label>
                  <input
                    class="input mono"
                    placeholder="https://api.deepseek.com/v1"
                    value={activeEditProfile.baseUrl}
                    onInput={(e) =>
                      updateProfileField(
                        activeEditProfile.id,
                        'baseUrl',
                        (e.currentTarget as HTMLInputElement).value,
                      )
                    }
                  />
                </div>
              </div>

              <div class="field">
                <label>API Key（本地 Ollama 可留空或填 ollama）</label>
                <div style="display: flex; gap: 6px;">
                  <input
                    class="input mono"
                    type={showKey ? 'text' : 'password'}
                    placeholder="sk-..."
                    value={activeEditProfile.apiKey}
                    onInput={(e) =>
                      updateProfileField(
                        activeEditProfile.id,
                        'apiKey',
                        (e.currentTarget as HTMLInputElement).value,
                      )
                    }
                  />
                  <button
                    class="btn"
                    style="white-space: nowrap;"
                    onClick={() => setShowKey((v) => !v)}
                  >
                    {showKey ? '隐藏' : '显示'}
                  </button>
                </div>
              </div>

              <div class="field model-picker-wrap">
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                  <label>模型名称 (Model)</label>
                  {modelsStatus && (
                    <span
                      style={{
                        fontSize: '11.5px',
                        color: modelsStatus.ok ? 'var(--success)' : 'var(--danger)',
                      }}
                    >
                      {modelsStatus.text}
                    </span>
                  )}
                </div>
                <div class="model-input-row">
                  <input
                    class="input mono"
                    placeholder="手动输入或点击右侧「拉取模型」选择"
                    value={activeEditProfile.model}
                    onFocus={() => {
                      if ((modelsByProfile[activeEditProfile.id]?.length ?? 0) > 0) {
                        setModelDropdownOpen(true);
                      }
                    }}
                    onInput={(e) =>
                      updateProfileField(
                        activeEditProfile.id,
                        'model',
                        (e.currentTarget as HTMLInputElement).value,
                      )
                    }
                  />
                  {(modelsByProfile[activeEditProfile.id]?.length ?? 0) > 0 && (
                    <button
                      type="button"
                      class="btn"
                      title="展开已拉取的模型列表"
                      onClick={() => setModelDropdownOpen((v) => !v)}
                    >
                      ▾
                    </button>
                  )}
                  <button
                    type="button"
                    class="btn"
                    style="white-space: nowrap;"
                    disabled={fetchingModels}
                    onClick={() => void fetchModelsForProfile(activeEditProfile)}
                  >
                    {fetchingModels ? '拉取中...' : '拉取模型'}
                  </button>
                </div>

                {modelDropdownOpen &&
                  (modelsByProfile[activeEditProfile.id]?.length ?? 0) > 0 && (
                    <div class="model-dropdown">
                      {(modelsByProfile[activeEditProfile.id]?.length ?? 0) > 6 && (
                        <div class="model-search-box">
                          <input
                            class="input mono"
                            style="padding: 5px 8px; font-size: 12px;"
                            placeholder="搜索过滤模型，例如 flash / v3 / qwen..."
                            value={modelSearch}
                            onInput={(e) =>
                              setModelSearch(
                                (e.currentTarget as HTMLInputElement).value,
                              )
                            }
                          />
                        </div>
                      )}
                      <div class="model-options-scroll">
                        {(modelsByProfile[activeEditProfile.id] ?? [])
                          .filter((id) =>
                            modelSearch.trim()
                              ? id
                                  .toLowerCase()
                                  .includes(modelSearch.trim().toLowerCase())
                              : true,
                          )
                          .map((modelId) => {
                            const isSelected = activeEditProfile.model === modelId;
                            return (
                              <button
                                key={modelId}
                                type="button"
                                class={`model-option-btn ${isSelected ? 'active' : ''}`}
                                onClick={() => {
                                  updateProfileField(
                                    activeEditProfile.id,
                                    'model',
                                    modelId,
                                  );
                                  setModelDropdownOpen(false);
                                }}
                              >
                                <span>{modelId}</span>
                                {isSelected && <span>✓</span>}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}
              </div>

              <div class="opt-grid-3">
                <div class="field">
                  <label>并发请求数 (1-8)</label>
                  <input
                    class="input"
                    type="number"
                    min={1}
                    max={8}
                    value={activeEditProfile.maxConcurrency}
                    onChange={(e) =>
                      updateProfileField(
                        activeEditProfile.id,
                        'maxConcurrency',
                        Number((e.currentTarget as HTMLInputElement).value),
                      )
                    }
                  />
                </div>
                <div class="field">
                  <label>每批最多段落数</label>
                  <input
                    class="input"
                    type="number"
                    min={1}
                    max={20}
                    value={activeEditProfile.batchMaxItems}
                    onChange={(e) =>
                      updateProfileField(
                        activeEditProfile.id,
                        'batchMaxItems',
                        Number((e.currentTarget as HTMLInputElement).value),
                      )
                    }
                  />
                </div>
                <div class="field">
                  <label>温度 (Temperature)</label>
                  <input
                    class="input"
                    type="number"
                    step={0.1}
                    min={0}
                    max={1.5}
                    value={activeEditProfile.temperature}
                    onChange={(e) =>
                      updateProfileField(
                        activeEditProfile.id,
                        'temperature',
                        Number((e.currentTarget as HTMLInputElement).value),
                      )
                    }
                  />
                </div>
              </div>

              <div class="field">
                <label>自定义系统提示词（留空则使用内置翻译提示词）</label>
                <textarea
                  class="textarea"
                  placeholder="可选：例如要求保留特定领域术语、偏向直译或学术书面语风格..."
                  value={activeEditProfile.systemPrompt || ''}
                  onInput={(e) =>
                    updateProfileField(
                      activeEditProfile.id,
                      'systemPrompt',
                      (e.currentTarget as HTMLTextAreaElement).value,
                    )
                  }
                />
              </div>

              {testResult && (
                <div class={`opt-test-result ${testResult.ok ? 'ok' : 'err'}`}>
                  {testResult.ok
                    ? `✓ 连接成功 (${testResult.latencyMs}ms)：${testResult.sample}`
                    : `✕ 测试失败：${testResult.error}`}
                </div>
              )}

              <div class="opt-actions">
                <div style="display: flex; gap: 8px;">
                  {settings.activeProfileId !== activeEditProfile.id && (
                    <button
                      class="btn btn-primary"
                      onClick={() =>
                        void commit({
                          ...settings,
                          activeProfileId: activeEditProfile.id,
                        })
                      }
                    >
                      设为当前使用
                    </button>
                  )}
                  <button
                    class="btn"
                    disabled={testing}
                    onClick={() => void testProfile(activeEditProfile)}
                  >
                    {testing ? '测试中...' : '测试连接'}
                  </button>
                </div>

                {settings.profiles.length > 1 && (
                  <button
                    class="btn btn-danger btn-sm"
                    onClick={() => deleteProfile(activeEditProfile.id)}
                  >
                    删除此配置
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {tab === 'sites' && (
        <div class="opt-stack">
          <div>
            <div class="opt-section-head">
              <div>
                <h2 class="opt-section-title">自定义站点规则（第一层：零代码精准适配）</h2>
                <div class="field-hint">
                  针对排版特殊的网站，可指定抓取/排除选择器、启用 &lt;br&gt; 切分、调整挂载位置或注入临时修复 CSS。
                </div>
              </div>
              <div style="display: flex; gap: 6px;">
                <button class="btn btn-sm" onClick={exportRulesJson}>
                  导出 JSON
                </button>
                <label class="btn btn-sm">
                  导入 JSON
                  <input
                    type="file"
                    accept="application/json"
                    style="display: none;"
                    onChange={(e) => {
                      const input = e.currentTarget as HTMLInputElement;
                      importRulesJson(input.files?.[0] ?? null);
                      input.value = '';
                    }}
                  />
                </label>
                <button class="btn btn-primary btn-sm" onClick={addSiteRule}>
                  + 新建规则
                </button>
              </div>
            </div>

            {importError && (
              <div class="opt-test-result err" style="margin-bottom: 12px;">
                导入失败：{importError}
              </div>
            )}

            {settings.siteRules.length === 0 ? (
              <div class="card muted" style="text-align: center; padding: 24px;">
                还没有自定义站点规则。点击右上角「+ 新建规则」，或在浏览特殊网站时从 Popup 点击「为此站点定制规则」。
              </div>
            ) : (
              <div class="opt-split">
                <aside class="opt-list">
                  {settings.siteRules.map((r) => (
                    <button
                      key={r.id}
                      class={`opt-list-item ${activeEditRule?.id === r.id ? 'selected' : ''}`}
                      onClick={() => setSelectedRuleId(r.id)}
                    >
                      <div class="opt-list-item-top">
                        <span>{r.name || '未命名规则'}</span>
                        {!r.enabled && <span class="badge badge-muted">已停用</span>}
                      </div>
                      <span class="opt-list-item-sub mono">{r.match || '未填匹配规则'}</span>
                    </button>
                  ))}
                </aside>

                {activeEditRule && (
                  <section class="card opt-form">
                    <div class="opt-grid-2">
                      <div class="field">
                        <label>规则名称</label>
                        <input
                          class="input"
                          value={activeEditRule.name}
                          onInput={(e) =>
                            updateRuleField(
                              activeEditRule.id,
                              'name',
                              (e.currentTarget as HTMLInputElement).value,
                            )
                          }
                        />
                      </div>
                      <div class="field">
                        <label>URL 匹配模式</label>
                        <input
                          class="input mono"
                          placeholder="example.com 或 *.site.com/docs/* 或 /regex/"
                          value={activeEditRule.match}
                          onInput={(e) =>
                            updateRuleField(
                              activeEditRule.id,
                              'match',
                              (e.currentTarget as HTMLInputElement).value,
                            )
                          }
                        />
                      </div>
                    </div>

                    <div class="opt-grid-2">
                      <div class="field">
                        <label>目标 CSS 选择器（每行一个，留空则用通用扫描）</label>
                        <textarea
                          class="textarea mono"
                          placeholder={'.article-body\n.comment-content'}
                          value={(activeEditRule.selectors ?? []).join('\n')}
                          onInput={(e) =>
                            updateRuleField(
                              activeEditRule.id,
                              'selectors',
                              linesToArray((e.currentTarget as HTMLTextAreaElement).value),
                            )
                          }
                        />
                      </div>
                      <div class="field">
                        <label>排除 CSS 选择器（每行一个）</label>
                        <textarea
                          class="textarea mono"
                          placeholder={'.sidebar\n.author-name\n.code-toolbar'}
                          value={(activeEditRule.excludeSelectors ?? []).join('\n')}
                          onInput={(e) =>
                            updateRuleField(
                              activeEditRule.id,
                              'excludeSelectors',
                              linesToArray((e.currentTarget as HTMLTextAreaElement).value),
                            )
                          }
                        />
                      </div>
                    </div>

                    <div class="opt-grid-2">
                      <div class="field">
                        <label>此站展示模式</label>
                        <select
                          class="select"
                          value={activeEditRule.displayMode ?? 'inherit'}
                          onChange={(e) =>
                            updateRuleField(
                              activeEditRule.id,
                              'displayMode',
                              (e.currentTarget as HTMLSelectElement)
                                .value as SiteDisplayMode,
                            )
                          }
                        >
                          <option value="inherit">跟随全局默认</option>
                          <option value="bilingual">固定为：双语对照</option>
                          <option value="translatedOnly">固定为：仅显示译文</option>
                        </select>
                      </div>

                      <div class="field">
                        <label>译文挂载位置</label>
                        <select
                          class="select"
                          value={activeEditRule.insertMode ?? 'append'}
                          onChange={(e) =>
                            updateRuleField(
                              activeEditRule.id,
                              'insertMode',
                              (e.currentTarget as HTMLSelectElement).value as InsertMode,
                            )
                          }
                        >
                          <option value="append">块内末尾 (append)</option>
                          <option value="after">块后同级节点 (after · 适配 Flex/Grid)</option>
                        </select>
                      </div>
                    </div>

                    <div class="opt-grid-2">
                      <div class="field">
                        <label>按 &lt;br&gt; 拆分段落</label>
                        <label class="switch" style="margin-top: 6px;">
                          <input
                            type="checkbox"
                            checked={Boolean(activeEditRule.splitBr)}
                            onChange={(e) =>
                              updateRuleField(
                                activeEditRule.id,
                                'splitBr',
                                (e.currentTarget as HTMLInputElement).checked,
                              )
                            }
                          />
                          <span class="switch-track" />
                        </label>
                      </div>

                      <div class="field">
                        <label>访问该站自动翻译</label>
                        <label class="switch" style="margin-top: 6px;">
                          <input
                            type="checkbox"
                            checked={Boolean(activeEditRule.autoTranslate)}
                            onChange={(e) =>
                              updateRuleField(
                                activeEditRule.id,
                                'autoTranslate',
                                (e.currentTarget as HTMLInputElement).checked,
                              )
                            }
                          />
                          <span class="switch-track" />
                        </label>
                      </div>
                    </div>

                    <div class="field">
                      <label>单站排版修复 CSS（仅翻译开启时注入，关闭自动移除）</label>
                      <textarea
                        class="textarea mono"
                        placeholder={
                          '/* 例如解除标题两行截断 */\n.card-title { -webkit-line-clamp: unset !important; max-height: none !important; }'
                        }
                        value={activeEditRule.extraCss ?? ''}
                        onInput={(e) =>
                          updateRuleField(
                            activeEditRule.id,
                            'extraCss',
                            (e.currentTarget as HTMLTextAreaElement).value,
                          )
                        }
                      />
                    </div>

                    <div class="field">
                      <label>站点语境提示（附加给大模型，提升专有名词准确度）</label>
                      <input
                        class="input"
                        placeholder="例如：Rust 官方文档，保留 trait、lifetime、crate 等术语"
                        value={activeEditRule.contextHint ?? ''}
                        onInput={(e) =>
                          updateRuleField(
                            activeEditRule.id,
                            'contextHint',
                            (e.currentTarget as HTMLInputElement).value,
                          )
                        }
                      />
                    </div>

                    <div class="opt-actions">
                      <label style="display: inline-flex; align-items: center; gap: 8px; cursor: pointer;">
                        <input
                          type="checkbox"
                          checked={activeEditRule.enabled}
                          onChange={(e) =>
                            updateRuleField(
                              activeEditRule.id,
                              'enabled',
                              (e.currentTarget as HTMLInputElement).checked,
                            )
                          }
                        />
                        <span>启用此规则</span>
                      </label>
                      <button
                        class="btn btn-danger btn-sm"
                        onClick={() => deleteSiteRule(activeEditRule.id)}
                      >
                        删除规则
                      </button>
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>

          <section class="card">
            <h2 class="opt-section-title">内置代码级适配器（第二层：src/adapters/）</h2>
            <p class="field-hint" style="margin: 0 0 12px;">
              对于极端复杂的网页结构，可直接在项目源码 <code class="mono">src/adapters/</code> 新增独立 TS 适配器。若你也对同一网站配置了上方自定义规则，你的规则将优先生效。
            </p>
            <div style="display: flex; flex-direction: column; gap: 8px;">
              {BUILTIN_ADAPTERS.map((adapter) => {
                const enabled = !settings.disabledAdapterIds.includes(adapter.id);
                return (
                  <div key={adapter.id} class="adapter-item">
                    <div>
                      <div style="display: flex; align-items: center; gap: 8px;">
                        <strong>{adapter.name}</strong>
                        <span class="badge badge-muted mono">{adapter.matchHint}</span>
                      </div>
                      <div class="field-hint" style="margin-top: 2px;">
                        {adapter.description}
                      </div>
                    </div>
                    <label class="switch">
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(e) =>
                          toggleAdapter(
                            adapter.id,
                            (e.currentTarget as HTMLInputElement).checked,
                          )
                        }
                      />
                      <span class="switch-track" />
                    </label>
                  </div>
                );
              })}
            </div>
          </section>

          <section class="card">
            <h2 class="opt-section-title">自动翻译域名快捷列表</h2>
            {settings.autoTranslateDomains.length === 0 ? (
              <div class="field-hint">
                暂无快捷域名。在任意网页打开插件 Popup 即可一键开启「在此域名自动翻译」。
              </div>
            ) : (
              <div class="tag-list">
                {settings.autoTranslateDomains.map((domain) => (
                  <span key={domain} class="tag-pill mono">
                    {domain}
                    <button
                      aria-label={`移除 ${domain}`}
                      onClick={() => removeAutoDomain(domain)}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'display' && (
        <div class="opt-stack">
          <section class="card opt-form">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;">
              <h2 class="opt-section-title" style="margin-bottom: 0;">排版模式与实时预览</h2>
              <div class="preset-row">
                {(
                  [
                    { value: 'bilingual', label: '双语对照' },
                    { value: 'translatedOnly', label: '仅显示译文' },
                  ] as Array<{ value: DisplayMode; label: string }>
                ).map((m) => (
                  <button
                    key={m.value}
                    class={`btn btn-sm ${settings.display.mode === m.value ? 'btn-active' : ''}`}
                    onClick={() =>
                      void commit({
                        ...settings,
                        display: { ...settings.display, mode: m.value },
                      })
                    }
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div class="preview-box">
              {settings.display.mode === 'bilingual' && (
                <div>
                  Modern browsers can render bilingual layouts cleanly without mutating{' '}
                  <code class="preview-inline-code">React</code> DOM trees.
                </div>
              )}
              <div
                style={
                  settings.display.mode === 'translatedOnly'
                    ? undefined
                    : {
                        marginTop: `${settings.display.marginTop}em`,
                        fontSize: `${settings.display.fontScale}em`,
                        opacity: settings.display.opacity,
                        paddingLeft:
                          settings.display.theme === 'quote' ? '0.65em' : undefined,
                        borderLeft:
                          settings.display.theme === 'quote'
                            ? '2px solid color-mix(in srgb, currentColor 32%, transparent)'
                            : undefined,
                        paddingBottom:
                          settings.display.theme === 'underline' ? '0.2em' : undefined,
                        borderBottom:
                          settings.display.theme === 'underline'
                            ? '1px dashed color-mix(in srgb, currentColor 28%, transparent)'
                            : undefined,
                        padding:
                          settings.display.theme === 'accent'
                            ? '0.35em 0.6em'
                            : undefined,
                        borderRadius:
                          settings.display.theme === 'accent' ? '6px' : undefined,
                        background:
                          settings.display.theme === 'accent'
                            ? 'color-mix(in srgb, currentColor 6%, transparent)'
                            : undefined,
                      }
                }
              >
                现代浏览器可以在不破坏 <code class="preview-inline-code">React</code> DOM
                树的前提下，优雅地渲染{settings.display.mode === 'translatedOnly' ? '纯净译文' : '双语对照'}排版。
              </div>
            </div>

            <div class="field">
              <label>译文样式主题</label>
              <div class="preset-row">
                {THEME_OPTIONS.map((item) => (
                  <button
                    key={item.value}
                    class={`btn btn-sm ${settings.display.theme === item.value ? 'btn-active' : ''}`}
                    onClick={() =>
                      void commit({
                        ...settings,
                        display: { ...settings.display, theme: item.value },
                      })
                    }
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div class="opt-grid-3">
              <div class="field">
                <label>字号比例 ({Math.round(settings.display.fontScale * 100)}%)</label>
                <input
                  type="range"
                  min={0.8}
                  max={1.15}
                  step={0.02}
                  value={settings.display.fontScale}
                  onInput={(e) =>
                    void commit({
                      ...settings,
                      display: {
                        ...settings.display,
                        fontScale: Number((e.currentTarget as HTMLInputElement).value),
                      },
                    })
                  }
                />
              </div>

              <div class="field">
                <label>译文不透明度 ({Math.round(settings.display.opacity * 100)}%)</label>
                <input
                  type="range"
                  min={0.5}
                  max={1}
                  step={0.02}
                  value={settings.display.opacity}
                  onInput={(e) =>
                    void commit({
                      ...settings,
                      display: {
                        ...settings.display,
                        opacity: Number((e.currentTarget as HTMLInputElement).value),
                      },
                    })
                  }
                />
              </div>

              <div class="field">
                <label>段前间距 ({settings.display.marginTop.toFixed(2)}em)</label>
                <input
                  type="range"
                  min={0.1}
                  max={0.8}
                  step={0.05}
                  value={settings.display.marginTop}
                  onInput={(e) =>
                    void commit({
                      ...settings,
                      display: {
                        ...settings.display,
                        marginTop: Number((e.currentTarget as HTMLInputElement).value),
                      },
                    })
                  }
                />
              </div>
            </div>

            <div class="field">
              <label>全局自定义 CSS（可选，作用于 .tp-trans）</label>
              <textarea
                class="textarea mono"
                placeholder=".tp-trans { letter-spacing: 0.01em; }"
                value={settings.display.customCss}
                onInput={(e) =>
                  void commit({
                    ...settings,
                    display: {
                      ...settings.display,
                      customCss: (e.currentTarget as HTMLTextAreaElement).value,
                    },
                  })
                }
              />
            </div>
          </section>

          <section class="card opt-form">
            <h2 class="opt-section-title" style="margin-bottom: 0;">YouTube 视频字幕设置</h2>
            <div class="field-hint">
              在 YouTube 播放页右下角控制栏点击「译」开启当前视频字幕翻译（切新视频自动恢复关闭以节省 Token；右键「译」按钮或按 <span class="kbd">Alt+S</span> 可秒切双语/仅译文）。
            </div>

            <div class="opt-grid-3">
              <div class="field">
                <label>视频字幕默认排版</label>
                <select
                  class="select"
                  value={settings.subtitle.mode}
                  onChange={(e) =>
                    void commit({
                      ...settings,
                      subtitle: {
                        ...settings.subtitle,
                        mode: (e.currentTarget as HTMLSelectElement).value as DisplayMode,
                      },
                    })
                  }
                >
                  <option value="bilingual">双语（上译文 + 下小字原文）</option>
                  <option value="translatedOnly">单行仅显示译文</option>
                </select>
              </div>

              <div class="field">
                <label>字幕字号比例 ({Math.round(settings.subtitle.fontScale * 100)}%)</label>
                <input
                  type="range"
                  min={0.75}
                  max={1.4}
                  step={0.05}
                  value={settings.subtitle.fontScale}
                  onInput={(e) =>
                    void commit({
                      ...settings,
                      subtitle: {
                        ...settings.subtitle,
                        fontScale: Number((e.currentTarget as HTMLInputElement).value),
                      },
                    })
                  }
                />
              </div>

              <div class="field">
                <label>滑动预翻译窗口 ({settings.subtitle.lookaheadSeconds} 秒)</label>
                <input
                  type="range"
                  min={60}
                  max={180}
                  step={15}
                  value={settings.subtitle.lookaheadSeconds}
                  onInput={(e) =>
                    void commit({
                      ...settings,
                      subtitle: {
                        ...settings.subtitle,
                        lookaheadSeconds: Number(
                          (e.currentTarget as HTMLInputElement).value,
                        ),
                      },
                    })
                  }
                />
              </div>
            </div>

            <div class="toggle-row" style="padding-top: 4px;">
              <div>
                <div>优先使用创作者上传的官方人工中文字幕</div>
                <div class="field-hint">
                  若视频自带非机器生成的官方目标语言字幕，直接对齐展示（零延迟、零 Token 消耗）
                </div>
              </div>
              <label class="switch">
                <input
                  type="checkbox"
                  checked={settings.subtitle.preferHumanTargetTrack}
                  onChange={(e) =>
                    void commit({
                      ...settings,
                      subtitle: {
                        ...settings.subtitle,
                        preferHumanTargetTrack: (e.currentTarget as HTMLInputElement)
                          .checked,
                      },
                    })
                  }
                />
                <span class="switch-track" />
              </label>
            </div>
          </section>

          <section class="card">
            <h2 class="opt-section-title">侧边贴边微胶囊与阅读行为</h2>
            <div class="toggle-row">
              <div>
                <div>右侧贴边微胶囊（单击即翻译，支持上下拖动）</div>
                <div class="field-hint">
                  智能模式下按正文段落抽样：纯中文页自动隐藏，外文页及中英混排页自动显示
                </div>
              </div>
              <select
                class="select"
                style="width: auto;"
                value={settings.capsuleMode}
                onChange={(e) =>
                  void commit({
                    ...settings,
                    capsuleMode: (e.currentTarget as HTMLSelectElement).value as CapsuleMode,
                  })
                }
              >
                <option value="smart">智能显示（仅外文 / 混排页）</option>
                <option value="always">始终显示</option>
                <option value="off">关闭悬浮微标</option>
              </select>
            </div>

            {settings.hiddenCapsuleDomains.length > 0 && (
              <div class="toggle-row" style="flex-direction: column; align-items: flex-start;">
                <div class="field-hint">已手动隐藏侧边微标的网站（点击 × 恢复显示）：</div>
                <div class="tag-list">
                  {settings.hiddenCapsuleDomains.map((domain) => (
                    <span key={domain} class="tag-pill mono">
                      {domain}
                      <button
                        aria-label={`恢复 ${domain}`}
                        onClick={() => removeHiddenCapsuleDomain(domain)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div class="toggle-row">
              <div>
                <div>保护行内代码标签</div>
                <div class="field-hint">
                  将 &lt;code&gt; / &lt;kbd&gt; 自动包裹为反引号送入大模型，防止变量名与命令被误译
                </div>
              </div>
              <label class="switch">
                <input
                  type="checkbox"
                  checked={settings.preserveInlineCode}
                  onChange={(e) =>
                    void commit({
                      ...settings,
                      preserveInlineCode: (e.currentTarget as HTMLInputElement).checked,
                    })
                  }
                />
                <span class="switch-track" />
              </label>
            </div>

            <div class="toggle-row">
              <div>
                <div>自动跳过已是目标语言的段落</div>
                <div class="field-hint">
                  例如目标语言为简体中文时，自动跳过本就是中文的段落以节省 Token
                </div>
              </div>
              <label class="switch">
                <input
                  type="checkbox"
                  checked={settings.skipTargetLang}
                  onChange={(e) =>
                    void commit({
                      ...settings,
                      skipTargetLang: (e.currentTarget as HTMLInputElement).checked,
                    })
                  }
                />
                <span class="switch-track" />
              </label>
            </div>

            <div class="toggle-row">
              <div>
                <div>译文内存缓存（当前已缓存 {cacheSize} 段）</div>
                <div class="field-hint">
                  快捷键：<span class="kbd">Alt+A</span> 开关翻译 ·{' '}
                  <span class="kbd">Alt+S</span> 切换「双语 / 仅译文」（也可右键页面侧边微胶囊快切）
                </div>
              </div>
              <button class="btn btn-sm" onClick={() => void clearCache()}>
                清空缓存
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function linesToArray(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}
