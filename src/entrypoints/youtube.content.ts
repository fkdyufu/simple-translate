import { defineContentScript } from 'wxt/utils/define-content-script';
import { browser } from 'wxt/browser';
import {
  getSettings,
  isContextInvalidatedError,
  isExtensionContextValid,
  onSettingsChange,
  updateSettings,
} from '@/core/storage';
import type {
  ContentMessage,
  DisplayMode,
  ExtensionSettings,
  TranslateBatchRequest,
  TranslateStreamEvent,
} from '@/core/types';
import {
  alignOfficialBilingualCues,
  findActiveCue,
  parseTrackPayload,
} from '@/subtitles/cue-processor';
import { SlidingSubtitleTranslator } from '@/subtitles/sliding-translator';
import { isAsrTrack, selectSubtitleTracks } from '@/subtitles/track-selector';
import type {
  MainBridgeRequest,
  MainBridgeResponse,
  SubtitleCue,
  YouTubeVideoMeta,
} from '@/subtitles/types';
import { YouTubePlayerUI } from '@/subtitles/youtube-ui';

class YouTubeSubtitleController {
  private settings: ExtensionSettings | null = null;
  private readonly ui: YouTubePlayerUI;

  private active = false;
  private initializing = false;
  private currentVideoId = '';
  private sessionSeq = 0;

  private cues: SubtitleCue[] = [];
  private sliding: SlidingSubtitleTranslator | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private syncTickTimer: ReturnType<typeof setInterval> | null = null;
  private mountCheckTimer: ReturnType<typeof setInterval> | null = null;
  private unwatchSettings: (() => void) | null = null;
  private disposed = false;
  private port: ReturnType<typeof browser.runtime.connect> | null = null;
  private readonly requestGenMap = new Map<string, number>();
  private reqSeq = 0;
  private bridgeSeq = 0;

  constructor() {
    this.ui = new YouTubePlayerUI(document, {
      onToggle: () => {
        void this.toggle().catch((err) => this.handleAsyncError(err));
      },
      onToggleMode: () => {
        void this.toggleSubtitleMode().catch((err) => this.handleAsyncError(err));
      },
      onBottomPercentChange: (bottomPercent) => {
        if (!isExtensionContextValid()) return;
        void updateSettings((curr) => ({
          ...curr,
          subtitle: { ...curr.subtitle, bottomPercent },
        })).catch((err) => this.handleAsyncError(err));
      },
    });
  }

  private readonly onNavigate = () => this.handleNavigation();

  async init(): Promise<void> {
    if (!isExtensionContextValid()) return;
    this.settings = await getSettings();
    if (!isExtensionContextValid() || this.disposed) return;
    this.ui.applySettings(this.settings.subtitle);

    this.unwatchSettings = onSettingsChange((next) => {
      if (this.disposed || !isExtensionContextValid()) return;
      const prevLang = this.settings?.targetLang;
      const prevProfile = this.settings?.activeProfileId;
      this.settings = next;
      this.ui.applySettings(next.subtitle);
      this.sliding?.setLookaheadMs(next.subtitle.lookaheadSeconds * 1000);
      this.renderCurrentTime();

      if (
        this.active &&
        (prevLang !== next.targetLang || prevProfile !== next.activeProfileId)
      ) {
        void this.restartCurrentVideo().catch((err) => this.handleAsyncError(err));
      }
    });

    try {
      browser.runtime.onMessage.addListener((rawMsg: unknown) => {
        if (this.disposed || !isExtensionContextValid()) return;
        const msg = rawMsg as ContentMessage | undefined;
        if (msg?.type === 'TOGGLE_DISPLAY_MODE' && this.active) {
          void this.toggleSubtitleMode().catch((err) => this.handleAsyncError(err));
        }
      });
    } catch {
      return;
    }

    // Observe YouTube SPA navigation -> reset to OFF on every new video (per user design A1)
    window.addEventListener('yt-navigate-finish', this.onNavigate);
    window.addEventListener('popstate', this.onNavigate);

    this.handleNavigation();

    // Lightweight periodic check to keep button mounted when YouTube dynamically rebuilds #movie_player
    this.mountCheckTimer = setInterval(() => {
      if (!isExtensionContextValid()) {
        this.dispose();
        return;
      }
      if (this.isWatchPage()) {
        const nextVid = this.extractVideoId();
        if (nextVid && nextVid !== this.currentVideoId) {
          this.handleNavigation();
        }
        this.ui.ensureMounted();
      }
    }, 1200);
  }

  private handleNavigation(): void {
    const vid = this.extractVideoId();
    if (vid !== this.currentVideoId) {
      // Every new video defaults to OFF to save tokens (User Decision A1)
      this.stop();
      this.currentVideoId = vid;
    }
    if (this.isWatchPage()) {
      this.ui.ensureMounted();
    }
  }

  async toggle(): Promise<void> {
    if (!isExtensionContextValid()) {
      this.dispose();
      this.ui.showToast('插件已更新，请按 F5 刷新页面后使用', 2800);
      return;
    }
    if (this.active || this.initializing) {
      this.stop();
      this.ui.showToast('已关闭 AI 字幕');
    } else {
      await this.start();
    }
  }

  async toggleSubtitleMode(): Promise<void> {
    if (!isExtensionContextValid()) {
      this.dispose();
      this.ui.showToast('插件已更新，请按 F5 刷新页面后使用', 2800);
      return;
    }
    if (!this.settings) {
      this.settings = await getSettings();
    }
    const nextMode: DisplayMode =
      this.settings.subtitle.mode === 'bilingual' ? 'translatedOnly' : 'bilingual';

    this.settings = await updateSettings((curr) => ({
      ...curr,
      subtitle: { ...curr.subtitle, mode: nextMode },
    }));

    this.ui.applySettings(this.settings.subtitle);
    this.renderCurrentTime();
    this.ui.showToast(
      nextMode === 'translatedOnly' ? '字幕排版：仅显示译文' : '字幕排版：双语对照',
    );
  }

  private async restartCurrentVideo(): Promise<void> {
    this.stop();
    await this.start();
  }

  async start(): Promise<void> {
    const videoId = this.extractVideoId();
    if (!videoId) return;

    if (!this.settings) {
      this.settings = await getSettings();
    }

    const mySession = ++this.sessionSeq;
    this.currentVideoId = videoId;
    this.initializing = true;
    this.active = true;
    this.ui.ensureMounted();
    this.ui.setState(true, true);

    try {
      const meta = await this.requestVideoMeta(videoId);
      if (mySession !== this.sessionSeq) return;

      const selection = selectSubtitleTracks(
        meta.tracks,
        this.settings.targetLang,
        this.settings.subtitle.preferHumanTargetTrack,
      );

      if (selection.strategy === 'none') {
        this.stop();
        this.ui.showToast('该视频暂无可用字幕轨', 2400);
        return;
      }

      this.bindVideoElement();

      // Case 1: Creator uploaded an official human target-language subtitle track -> 0 LLM tokens!
      if (selection.strategy === 'official-target') {
        const targetRaw = await this.requestTrackData(
          videoId,
          selection.targetTrack.baseUrl,
          selection.targetTrack.languageCode,
        );
        if (mySession !== this.sessionSeq) return;

        const targetCues = parseTrackPayload(
          targetRaw,
          isAsrTrack(selection.targetTrack),
        );

        let sourceCues: SubtitleCue[] | undefined;
        if (selection.sourceTrack) {
          try {
            const sourceRaw = await this.requestTrackData(
              videoId,
              selection.sourceTrack.baseUrl,
              selection.sourceTrack.languageCode,
            );
            sourceCues = parseTrackPayload(
              sourceRaw,
              isAsrTrack(selection.sourceTrack),
            );
          } catch {
            // Optional source track failure should not block official target subtitles
          }
        }
        if (mySession !== this.sessionSeq) return;

        this.cues = alignOfficialBilingualCues(targetCues, sourceCues);
        this.sliding = null;
        this.initializing = false;
        this.ui.setState(true, false);
        this.renderCurrentTime();
        this.ui.showToast('已启用官方人工中文字幕（零 Token 消耗）', 2000);
        return;
      }

      // Case 2: Video is already natively in target language
      if (selection.strategy === 'already-target') {
        const raw = await this.requestTrackData(
          videoId,
          selection.targetTrack.baseUrl,
          selection.targetTrack.languageCode,
        );
        if (mySession !== this.sessionSeq) return;
        const parsed = parseTrackPayload(raw, isAsrTrack(selection.targetTrack));
        this.cues = alignOfficialBilingualCues(parsed);
        this.sliding = null;
        this.initializing = false;
        this.ui.setState(true, false);
        this.renderCurrentTime();
        this.ui.showToast('当前视频已是目标语言字幕', 1800);
        return;
      }

      // Case 3: Foreign track -> Sliding-Window LLM Pre-Translation
      const sourceRaw = await this.requestTrackData(
        videoId,
        selection.sourceTrack.baseUrl,
        selection.sourceTrack.languageCode,
      );
      if (mySession !== this.sessionSeq) return;

      const parsedCues = parseTrackPayload(
        sourceRaw,
        isAsrTrack(selection.sourceTrack),
      );
      if (parsedCues.length === 0) {
        this.stop();
        this.ui.showToast('未能解析到有效字幕句子', 2200);
        return;
      }

      this.cues = parsedCues;
      this.initializing = false;

      this.sliding = new SlidingSubtitleTranslator({
        cues: this.cues,
        videoTitle: meta.title,
        lookaheadMs: this.settings.subtitle.lookaheadSeconds * 1000,
        onResetInFlight: () => {
          this.disconnectPort();
        },
        onDispatchBatch: (job, generation) => {
          this.dispatchBatch(job.cues, job.contextHint, generation);
        },
      });

      const nowMs = this.getCurrentVideoTimeMs();
      this.sliding.tick(nowMs, true);
      this.syncLoadingState();
      this.renderCurrentTime();
    } catch (err) {
      if (mySession !== this.sessionSeq) return;
      this.stop();
      this.ui.showToast(
        err instanceof Error ? err.message : '字幕加载失败，请重试',
        2600,
      );
    }
  }

  stop(): void {
    this.sessionSeq++;
    this.initializing = false;
    this.active = false;
    this.cues = [];
    this.sliding = null;
    this.unbindVideoElement();
    this.disconnectPort();
    this.ui.setState(false, false);
  }

  private bindVideoElement(): void {
    this.unbindVideoElement();
    const video = document.querySelector<HTMLVideoElement>('#movie_player video');
    if (!video) return;
    this.videoEl = video;
    video.addEventListener('timeupdate', this.onVideoTimeUpdate);
    video.addEventListener('seeked', this.onVideoSeeked);
    // High-frequency 100ms sync timer so seamless cue transitions never lag behind 250ms timeupdate
    this.syncTickTimer = setInterval(() => {
      if (!this.active || !this.videoEl || this.videoEl.paused) return;
      this.renderCurrentTime();
    }, 100);
  }

  private unbindVideoElement(): void {
    if (this.syncTickTimer) {
      clearInterval(this.syncTickTimer);
      this.syncTickTimer = null;
    }
    if (!this.videoEl) return;
    this.videoEl.removeEventListener('timeupdate', this.onVideoTimeUpdate);
    this.videoEl.removeEventListener('seeked', this.onVideoSeeked);
    this.videoEl = null;
  }

  private readonly onVideoTimeUpdate = () => {
    if (!this.active) return;
    const nowMs = this.getCurrentVideoTimeMs();
    this.sliding?.tick(nowMs, false);
    this.renderCurrentTime(nowMs);
  };

  private readonly onVideoSeeked = () => {
    if (!this.active) return;
    const nowMs = this.getCurrentVideoTimeMs();
    this.sliding?.onSeek(nowMs);
    this.syncLoadingState();
    this.renderCurrentTime(nowMs);
  };

  private getCurrentVideoTimeMs(): number {
    const sec = this.videoEl?.currentTime ?? 0;
    return Math.max(0, Math.round(sec * 1000));
  }

  private renderCurrentTime(overrideMs?: number): void {
    if (!this.active) return;
    const timeMs = overrideMs ?? this.getCurrentVideoTimeMs();
    const cue = findActiveCue(this.cues, timeMs);
    const mode = this.settings?.subtitle.mode ?? 'bilingual';
    this.ui.renderCue(cue, mode);
  }

  private syncLoadingState(): void {
    const pending = Boolean(this.sliding?.hasPendingWork());
    this.ui.setState(this.active, this.initializing || pending);
  }

  private ensurePort(): ReturnType<typeof browser.runtime.connect> | null {
    if (this.port) return this.port;
    if (!isExtensionContextValid()) {
      this.dispose();
      this.ui.showToast('插件已更新，请按 F5 刷新页面后使用', 2800);
      return null;
    }
    let port: ReturnType<typeof browser.runtime.connect>;
    try {
      port = browser.runtime.connect({ name: 'tp-translate-stream' });
    } catch (err) {
      if (isContextInvalidatedError(err) || !isExtensionContextValid()) {
        this.dispose();
        this.ui.showToast('插件已更新，请按 F5 刷新页面后使用', 2800);
        return null;
      }
      throw err;
    }
    this.port = port;

    port.onMessage.addListener((rawEvent: unknown) => {
      if (!this.active || !this.sliding) return;
      const event = rawEvent as TranslateStreamEvent;
      const gen = this.requestGenMap.get(event.requestId);
      if (gen !== undefined && gen !== this.sliding.getGeneration()) {
        return;
      }
      this.handleStreamEvent(event);
    });

    port.onDisconnect.addListener(() => {
      if (this.port === port) {
        this.port = null;
      }
    });

    return port;
  }

  private disconnectPort(): void {
    this.requestGenMap.clear();
    if (this.port) {
      try {
        this.port.disconnect();
      } catch {
        // Ignore
      }
      this.port = null;
    }
  }

  private dispatchBatch(
    batchCues: SubtitleCue[],
    contextHint: string,
    generation: number,
  ): void {
    if (!this.active || !this.settings || batchCues.length === 0) return;
    const port = this.ensurePort();
    if (!port) return;
    const requestId = `yt-req-${++this.reqSeq}`;
    this.requestGenMap.set(requestId, generation);

    const payload: TranslateBatchRequest = {
      type: 'TRANSLATE_BATCH',
      requestId,
      profileId: this.settings.activeProfileId,
      pageTitle: document.title.replace(/ - YouTube$/, ''),
      contextHint,
      targetLang: this.settings.targetLang,
      items: batchCues.map((c) => ({ id: c.id, text: c.sourceText })),
    };

    try {
      port.postMessage(payload);
      this.syncLoadingState();
    } catch {
      for (const c of batchCues) {
        this.sliding?.applyError(c.id);
      }
      this.syncLoadingState();
    }
  }

  private handleStreamEvent(event: TranslateStreamEvent): void {
    if (!this.sliding) return;
    switch (event.type) {
      case 'ITEM_DELTA':
        this.sliding.applyDelta(event.itemId, event.text);
        this.renderCurrentTime();
        break;
      case 'ITEM_DONE':
        this.sliding.applyDone(event.itemId, event.text);
        this.syncLoadingState();
        this.renderCurrentTime();
        break;
      case 'ITEM_ERROR':
        this.sliding.applyError(event.itemId);
        this.syncLoadingState();
        break;
      case 'BATCH_DONE':
        this.requestGenMap.delete(event.requestId);
        this.syncLoadingState();
        break;
      case 'BATCH_ERROR':
        this.requestGenMap.delete(event.requestId);
        this.syncLoadingState();
        this.ui.showToast(`字幕翻译出错：${event.error.slice(0, 48)}`, 2800);
        break;
    }
  }

  private isWatchPage(): boolean {
    return (
      location.pathname === '/watch' &&
      Boolean(new URLSearchParams(location.search).get('v'))
    );
  }

  private extractVideoId(): string {
    if (location.pathname !== '/watch') return '';
    return new URLSearchParams(location.search).get('v') ?? '';
  }

  private requestVideoMeta(videoId: string): Promise<YouTubeVideoMeta> {
    return this.callMainBridge({
      channel: 'tp-yt-bridge-req',
      requestId: `b-${++this.bridgeSeq}`,
      action: 'GET_VIDEO_META',
      videoId,
    }).then((res) => {
      if (!res.ok || !res.meta) {
        throw new Error(res.ok ? '未获取到视频字幕信息' : res.error);
      }
      return res.meta;
    });
  }

  private requestTrackData(
    videoId: string,
    baseUrl: string,
    languageCode: string,
  ): Promise<string> {
    return this.callMainBridge({
      channel: 'tp-yt-bridge-req',
      requestId: `b-${++this.bridgeSeq}`,
      action: 'FETCH_TRACK_DATA',
      videoId,
      baseUrl,
      languageCode,
    }).then((res) => {
      if (!res.ok || !res.rawTrack) {
        throw new Error(res.ok ? '字幕文件为空' : res.error);
      }
      return res.rawTrack;
    });
  }

  private callMainBridge(req: MainBridgeRequest): Promise<MainBridgeResponse> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        window.removeEventListener('message', onMsg);
        reject(new Error('读取 YouTube 播放器数据超时，请刷新页面重试'));
      }, 6500);

      const onMsg = (event: MessageEvent) => {
        if (event.source !== window) return;
        const data = event.data as MainBridgeResponse | undefined;
        if (
          !data ||
          data.channel !== 'tp-yt-bridge-res' ||
          data.requestId !== req.requestId
        ) {
          return;
        }
        clearTimeout(timeout);
        window.removeEventListener('message', onMsg);
        resolve(data);
      };

      window.addEventListener('message', onMsg);
      window.postMessage(req, location.origin);
    });
  }

  private handleAsyncError(err: unknown): void {
    if (isContextInvalidatedError(err) || !isExtensionContextValid()) {
      this.dispose();
      this.ui.showToast('插件已更新，请按 F5 刷新页面后使用', 2800);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    if (this.mountCheckTimer) {
      clearInterval(this.mountCheckTimer);
      this.mountCheckTimer = null;
    }
    this.unwatchSettings?.();
    this.unwatchSettings = null;
    window.removeEventListener('yt-navigate-finish', this.onNavigate);
    window.removeEventListener('popstate', this.onNavigate);
  }
}

export default defineContentScript({
  matches: ['*://*.youtube.com/*'],
  runAt: 'document_idle',
  main(ctx) {
    const controller = new YouTubeSubtitleController();
    ctx.onInvalidated(() => {
      controller.dispose();
    });
    void controller.init().catch(() => {
      controller.dispose();
    });
  },
});
