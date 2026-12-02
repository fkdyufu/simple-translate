import { defineContentScript } from 'wxt/utils/define-content-script';
import type {
  MainBridgeRequest,
  MainBridgeResponse,
  YouTubeCaptionTrack,
  YouTubeVideoMeta,
} from '@/subtitles/types';

interface YtPlayerElement extends HTMLElement {
  getPlayerResponse?: () => YtPlayerResponse | undefined;
  loadModule?: (mod: string) => void;
  setOption?: (mod: string, key: string, value: unknown) => void;
  getOption?: (mod: string, key: string) => unknown;
}

interface YtPlayerResponse {
  videoDetails?: {
    videoId?: string;
    title?: string;
    author?: string;
  };
  captions?: {
    playerCaptionsTracklistRenderer?: {
      captionTracks?: Array<{
        baseUrl?: string;
        languageCode?: string;
        vssId?: string;
        kind?: string;
        isTranslatable?: boolean;
        name?: { simpleText?: string; runs?: Array<{ text?: string }> };
      }>;
    };
  };
}

/**
 * 运行在 YouTube 页面 MAIN World 的轻量字幕桥接脚本：
 * 1. 被动监听播放器自身的 /api/timedtext 请求，捕获 YouTube 防爬 pot 令牌与原始字幕响应；
 * 2. 读取 #movie_player.getPlayerResponse() 获取 SPA 切视频后的最新字幕轨列表；
 * 3. 当直接请求 timedtext 因缺少 pot 返回空内容时，自动驱动播放器触发一次原生带签名字幕请求并完成恢复。
 */
export default defineContentScript({
  matches: ['*://*.youtube.com/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    const potByVideoId = new Map<string, string>();
    const cachedTimedText = new Map<string, string>();
    const potWaiters = new Map<string, Array<(pot: string) => void>>();

    function recordTimedTextUrl(rawUrl: string, responseText?: string) {
      try {
        const parsed = new URL(rawUrl, location.origin);
        if (!parsed.pathname.includes('/api/timedtext')) return;
        const v = parsed.searchParams.get('v');
        const pot = parsed.searchParams.get('pot');
        const lang = parsed.searchParams.get('lang') ?? '';
        const fmt = parsed.searchParams.get('fmt') ?? '';

        if (v && pot) {
          potByVideoId.set(v, pot);
          const waiters = potWaiters.get(v);
          if (waiters && waiters.length > 0) {
            potWaiters.delete(v);
            for (const resolve of waiters) resolve(pot);
          }
        }
        if (v && responseText && responseText.trim().length > 10) {
          cachedTimedText.set(`${v}|${lang}|${fmt || 'default'}`, responseText);
        }
      } catch {
        // Ignore malformed URLs
      }
    }

    // 1. Hook window.fetch for /api/timedtext
    const origFetch = window.fetch;
    window.fetch = async function (...args: Parameters<typeof fetch>) {
      const reqInfo = args[0];
      const urlStr =
        typeof reqInfo === 'string'
          ? reqInfo
          : reqInfo instanceof URL
            ? reqInfo.href
            : reqInfo?.url ?? '';

      const res = await origFetch.apply(this, args);
      if (urlStr.includes('/api/timedtext')) {
        recordTimedTextUrl(urlStr);
        try {
          const clone = res.clone();
          void clone.text().then((txt) => recordTimedTextUrl(urlStr, txt));
        } catch {
          // Ignore clone failures
        }
      }
      return res;
    };

    // 2. Hook XMLHttpRequest for /api/timedtext (YouTube desktop player primarily uses XHR)
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    const xhrUrlMap = new WeakMap<XMLHttpRequest, string>();

    XMLHttpRequest.prototype.open = function (
      method: string,
      url: string | URL,
      ...rest: unknown[]
    ) {
      const urlStr = typeof url === 'string' ? url : url.href;
      if (urlStr.includes('/api/timedtext')) {
        xhrUrlMap.set(this, urlStr);
        recordTimedTextUrl(urlStr);
      }
      return (origOpen as (...a: unknown[]) => unknown).call(
        this,
        method,
        url,
        ...rest,
      );
    };

    XMLHttpRequest.prototype.send = function (...args: Parameters<XMLHttpRequest['send']>) {
      const trackedUrl = xhrUrlMap.get(this);
      if (trackedUrl) {
        this.addEventListener(
          'load',
          () => {
            try {
              if (typeof this.responseText === 'string') {
                recordTimedTextUrl(trackedUrl, this.responseText);
              }
            } catch {
              // Ignore responseType !== '' / 'text'
            }
          },
          { once: true },
        );
      }
      return origSend.apply(this, args);
    };

    // 3. Respond to Isolated World requests
    window.addEventListener('message', (event) => {
      if (event.source !== window) return;
      const data = event.data as MainBridgeRequest | undefined;
      if (!data || data.channel !== 'tp-yt-bridge-req') return;

      void handleBridgeRequest(data).then((res) => {
        window.postMessage(res, location.origin);
      });
    });

    async function handleBridgeRequest(
      req: MainBridgeRequest,
    ): Promise<MainBridgeResponse> {
      try {
        if (req.action === 'GET_VIDEO_META') {
          const meta = await resolveVideoMeta(req.videoId);
          if (!meta) {
            return {
              channel: 'tp-yt-bridge-res',
              requestId: req.requestId,
              ok: false,
              error: '未能读取当前视频信息，请稍后再试',
            };
          }
          return {
            channel: 'tp-yt-bridge-res',
            requestId: req.requestId,
            ok: true,
            meta,
          };
        }

        if (req.action === 'FETCH_TRACK_DATA') {
          const rawTrack = await fetchTrackWithPotFallback(
            req.videoId,
            req.baseUrl,
            req.languageCode,
          );
          if (!rawTrack || !rawTrack.trim()) {
            return {
              channel: 'tp-yt-bridge-res',
              requestId: req.requestId,
              ok: false,
              error: '字幕内容为空，该视频字幕可能暂不可用',
            };
          }
          return {
            channel: 'tp-yt-bridge-res',
            requestId: req.requestId,
            ok: true,
            rawTrack,
          };
        }

        return {
          channel: 'tp-yt-bridge-res',
          requestId: (req as { requestId: string }).requestId,
          ok: false,
          error: '未知桥接指令',
        };
      } catch (err) {
        return {
          channel: 'tp-yt-bridge-res',
          requestId: req.requestId,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }

    async function resolveVideoMeta(
      expectedVideoId: string,
    ): Promise<YouTubeVideoMeta | null> {
      for (let attempt = 0; attempt < 8; attempt++) {
        const player = document.getElementById('movie_player') as YtPlayerElement | null;
        const playerRes = player?.getPlayerResponse?.();
        if (playerRes?.videoDetails?.videoId === expectedVideoId) {
          return formatPlayerResponse(playerRes, expectedVideoId);
        }

        const winRes = (window as unknown as { ytInitialPlayerResponse?: YtPlayerResponse })
          .ytInitialPlayerResponse;
        if (winRes?.videoDetails?.videoId === expectedVideoId) {
          return formatPlayerResponse(winRes, expectedVideoId);
        }

        await delay(220);
      }
      return null;
    }

    function formatPlayerResponse(
      res: YtPlayerResponse,
      videoId: string,
    ): YouTubeVideoMeta {
      const rawTracks =
        res.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
      const tracks: YouTubeCaptionTrack[] = rawTracks
        .filter((t) => Boolean(t.baseUrl && t.languageCode))
        .map((t) => ({
          baseUrl: t.baseUrl!,
          languageCode: t.languageCode!,
          vssId: t.vssId,
          kind: t.kind,
          isTranslatable: t.isTranslatable,
          name:
            t.name?.simpleText ??
            t.name?.runs?.map((r) => r.text ?? '').join('') ??
            t.languageCode,
        }));

      return {
        videoId,
        title: res.videoDetails?.title ?? document.title.replace(/ - YouTube$/, ''),
        author: res.videoDetails?.author,
        tracks,
      };
    }

    async function fetchTrackWithPotFallback(
      videoId: string,
      baseUrl: string,
      languageCode: string,
    ): Promise<string> {
      // Check sniffer cache first
      const cachedJson3 = cachedTimedText.get(`${videoId}|${languageCode}|json3`);
      if (cachedJson3 && cachedJson3.trim().length > 10) {
        return cachedJson3;
      }

      const tryDirect = async (pot?: string): Promise<string> => {
        const url = new URL(baseUrl, location.origin);
        url.searchParams.set('fmt', 'json3');
        if (pot) {
          url.searchParams.set('pot', pot);
          if (!url.searchParams.has('c')) {
            url.searchParams.set('c', 'WEB');
          }
        }
        const res = await origFetch(url.toString(), { credentials: 'same-origin' });
        if (!res.ok) return '';
        return await res.text();
      };

      const existingPot = potByVideoId.get(videoId);
      const firstTry = await tryDirect(existingPot);
      if (firstTry.trim().length > 10) {
        return firstTry;
      }

      // POT recovery: trigger #movie_player captions module briefly to elicit a signed request
      const player = document.getElementById('movie_player') as YtPlayerElement | null;
      if (player) {
        const waitForPot = new Promise<string | undefined>((resolve) => {
          const timer = setTimeout(() => resolve(potByVideoId.get(videoId)), 1600);
          const list = potWaiters.get(videoId) ?? [];
          list.push((pot) => {
            clearTimeout(timer);
            resolve(pot);
          });
          potWaiters.set(videoId, list);
        });

        try {
          player.loadModule?.('captions');
          player.setOption?.('captions', 'track', { languageCode });
        } catch {
          // Ignore player API quirks
        }

        const recoveredPot = await waitForPot;
        if (recoveredPot) {
          const secondTry = await tryDirect(recoveredPot);
          if (secondTry.trim().length > 10) {
            return secondTry;
          }
        }

        // Check if XHR sniffer captured default/srv3 XML format during caption activation
        for (const [key, val] of cachedTimedText.entries()) {
          if (key.startsWith(`${videoId}|${languageCode}|`) && val.trim().length > 10) {
            return val;
          }
        }
      }

      return firstTry;
    }

    function delay(ms: number): Promise<void> {
      return new Promise((r) => setTimeout(r, ms));
    }
  },
});
