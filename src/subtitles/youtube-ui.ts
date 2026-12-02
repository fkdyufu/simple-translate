import type { DisplayMode, SubtitleSettings } from '@/core/types';
import type { SubtitleCue } from './types';

export interface YouTubePlayerUICallbacks {
  onToggle: () => void;
  onToggleMode: () => void;
  onBottomPercentChange: (bottomPercent: number) => void;
}

const STYLE_ID = 'tp-yt-sub-style';
const BTN_CLASS = 'tp-yt-ctrl-btn';
const OVERLAY_ID = 'tp-yt-sub-overlay';
const TOAST_ID = 'tp-yt-sub-toast';

/**
 * YouTube 播放器原生风格控制栏按钮 + 全屏自适应字幕渲染层：
 * - 控制栏按钮嵌入 .ytp-right-controls（紧邻原生 CC 按钮），左键开关翻译，右键秒切「双语 / 仅译文」；
 * - 字幕层挂载在 #movie_player 内部，原生支持全屏、剧场模式与画中画尺寸缩放；
 * - 支持鼠标上下拖拽字幕位置，并在开启期间无损隐藏原生重叠碎字幕。
 */
export class YouTubePlayerUI {
  private btnEl: HTMLButtonElement | null = null;
  private overlayEl: HTMLElement | null = null;
  private boxEl: HTMLElement | null = null;
  private transLineEl: HTMLElement | null = null;
  private origLineEl: HTMLElement | null = null;
  private toastEl: HTMLElement | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  private active = false;
  private loading = false;
  private settings: SubtitleSettings = {
    mode: 'bilingual',
    preferHumanTargetTrack: true,
    lookaheadSeconds: 105,
    fontScale: 1,
    bottomPercent: 10,
    backgroundOpacity: 0.72,
  };

  constructor(
    private readonly doc: Document,
    private readonly callbacks: YouTubePlayerUICallbacks,
  ) {}

  ensureMounted(): boolean {
    this.ensureStyles();
    const player = this.doc.getElementById('movie_player');
    if (!player) return false;

    const rightControls = player.querySelector('.ytp-right-controls');
    if (rightControls && (!this.btnEl || !this.btnEl.isConnected)) {
      rightControls.querySelector(`.${BTN_CLASS}`)?.remove();

      const btn = this.doc.createElement('button');
      btn.type = 'button';
      btn.className = `ytp-button ${BTN_CLASS}`;
      btn.setAttribute('data-tp-injected-ui', '1');
      btn.setAttribute('translate', 'no');
      btn.title = '左键：开启/关闭 AI 字幕翻译\n右键：切换「双语 / 仅译文」(Alt+S)';
      btn.setAttribute('aria-label', 'AI 字幕翻译');

      const badge = this.doc.createElement('span');
      badge.className = 'tp-yt-badge';
      badge.textContent = '译';
      btn.appendChild(badge);

      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onToggle();
      });

      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.callbacks.onToggleMode();
      });

      const ccBtn = rightControls.querySelector('.ytp-subtitles-button');
      if (ccBtn && ccBtn.parentNode === rightControls) {
        rightControls.insertBefore(btn, ccBtn);
      } else {
        rightControls.prepend(btn);
      }
      this.btnEl = btn;
    }

    if (!this.overlayEl || !this.overlayEl.isConnected) {
      player.querySelector(`#${OVERLAY_ID}`)?.remove();
      player.querySelector(`#${TOAST_ID}`)?.remove();

      const overlay = this.doc.createElement('div');
      overlay.id = OVERLAY_ID;
      overlay.setAttribute('data-tp-injected-ui', '1');
      overlay.setAttribute('translate', 'no');
      overlay.className = 'notranslate';

      const box = this.doc.createElement('div');
      box.className = 'tp-yt-sub-box';
      box.hidden = true;

      const transLine = this.doc.createElement('div');
      transLine.className = 'tp-yt-sub-trans';

      const origLine = this.doc.createElement('div');
      origLine.className = 'tp-yt-sub-orig';

      box.append(transLine, origLine);
      overlay.appendChild(box);

      const toast = this.doc.createElement('div');
      toast.id = TOAST_ID;
      toast.setAttribute('data-tp-injected-ui', '1');
      toast.setAttribute('translate', 'no');
      toast.hidden = true;

      this.setupSubtitleDrag(box, player);

      player.append(overlay, toast);
      this.overlayEl = overlay;
      this.boxEl = box;
      this.transLineEl = transLine;
      this.origLineEl = origLine;
      this.toastEl = toast;
    }

    this.applySettings(this.settings);
    this.setState(this.active, this.loading);
    return true;
  }

  applySettings(settings: SubtitleSettings): void {
    this.settings = settings;
    if (this.overlayEl) {
      this.overlayEl.style.setProperty('--tp-sub-bottom', `${settings.bottomPercent}%`);
      this.overlayEl.style.setProperty('--tp-sub-scale', String(settings.fontScale));
      this.overlayEl.style.setProperty(
        '--tp-sub-bg-alpha',
        String(settings.backgroundOpacity),
      );
      this.overlayEl.classList.toggle(
        'tp-sub-lift-for-bar',
        settings.bottomPercent <= 15,
      );
    }
    if (this.origLineEl) {
      this.origLineEl.classList.toggle(
        'tp-sub-mode-only',
        settings.mode === 'translatedOnly',
      );
    }
  }

  setState(active: boolean, loading: boolean): void {
    this.active = active;
    this.loading = loading;

    const player = this.doc.getElementById('movie_player');
    player?.classList.toggle('tp-yt-subs-active', active);

    if (active) {
      this.doc.documentElement.setAttribute('data-tp-yt-sub-active', '1');
    } else {
      this.doc.documentElement.removeAttribute('data-tp-yt-sub-active');
    }

    if (this.btnEl) {
      this.btnEl.classList.toggle('is-active', active);
      this.btnEl.classList.toggle('is-loading', loading);
    }

    if (!active && this.boxEl) {
      this.boxEl.hidden = true;
    }
  }

  renderCue(cue: SubtitleCue | null, mode: DisplayMode): void {
    if (!this.boxEl || !this.transLineEl || !this.origLineEl) return;

    if (!this.active || !cue) {
      this.boxEl.hidden = true;
      return;
    }

    const hasTrans = Boolean(cue.translatedText && cue.translatedText.trim());
    const hasOrig = Boolean(cue.sourceText && cue.sourceText.trim());

    if (!hasTrans && !hasOrig) {
      this.boxEl.hidden = true;
      return;
    }

    this.boxEl.hidden = false;

    if (hasTrans) {
      this.transLineEl.textContent = cue.translatedText!;
      this.transLineEl.classList.remove('is-placeholder');
    } else {
      // While waiting ~0.5s for urgent first batch, show subtle loading hint or source
      this.transLineEl.textContent = mode === 'translatedOnly' ? cue.sourceText : '翻译中...';
      this.transLineEl.classList.add('is-placeholder');
    }

    const showOrig =
      mode === 'bilingual' &&
      hasOrig &&
      cue.sourceText.trim() !== (cue.translatedText ?? '').trim();

    this.origLineEl.hidden = !showOrig;
    if (showOrig) {
      this.origLineEl.textContent = cue.sourceText;
    }
  }

  showToast(message: string, durationMs = 1600): void {
    this.ensureMounted();
    if (!this.toastEl) return;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastEl.textContent = message;
    this.toastEl.hidden = false;
    this.toastTimer = setTimeout(() => {
      if (this.toastEl) this.toastEl.hidden = true;
      this.toastTimer = null;
    }, durationMs);
  }

  destroy(): void {
    this.setState(false, false);
    this.btnEl?.remove();
    this.overlayEl?.remove();
    this.toastEl?.remove();
    this.btnEl = null;
    this.overlayEl = null;
    this.boxEl = null;
    this.transLineEl = null;
    this.origLineEl = null;
    this.toastEl = null;
  }

  private setupSubtitleDrag(box: HTMLElement, player: HTMLElement): void {
    let dragging = false;
    let startY = 0;
    let startBottom = this.settings.bottomPercent;
    let moved = false;

    box.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      dragging = true;
      moved = false;
      startY = e.clientY;
      startBottom = this.settings.bottomPercent;
      try {
        box.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    });

    box.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dy = e.clientY - startY;
      if (!moved && Math.abs(dy) > 4) {
        moved = true;
      }
      if (moved) {
        const playerHeight = Math.max(player.clientHeight || 480, 180);
        const nextBottom = clamp(startBottom - (dy / playerHeight) * 100, 4, 82);
        this.settings = { ...this.settings, bottomPercent: nextBottom };
        this.applySettings(this.settings);
      }
    });

    const endDrag = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      try {
        if (box.hasPointerCapture?.(e.pointerId)) {
          box.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      if (moved) {
        this.callbacks.onBottomPercentChange(
          Math.round(this.settings.bottomPercent * 10) / 10,
        );
      }
    };

    box.addEventListener('pointerup', endDrag);
    box.addEventListener('pointercancel', endDrag);
  }

  private ensureStyles(): void {
    if (this.doc.getElementById(STYLE_ID)) return;
    const style = this.doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = YOUTUBE_SUBTITLE_STYLES;
    (this.doc.head || this.doc.documentElement).appendChild(style);
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

const YOUTUBE_SUBTITLE_STYLES = `
/* Hide native overlapping caption container ONLY while TranslatePlug subtitle is active */
#movie_player.tp-yt-subs-active .ytp-caption-window-container {
  opacity: 0 !important;
  pointer-events: none !important;
}

.tp-yt-ctrl-btn {
  display: inline-flex !important;
  align-items: center !important;
  justify-content: center !important;
  position: relative !important;
  width: 48px !important;
  height: 100% !important;
  vertical-align: top !important;
}

.tp-yt-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px 5px;
  border-radius: 4px;
  border: 1.5px solid rgba(255, 255, 255, 0.85);
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1.1;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  transition: color 0.15s ease, border-color 0.15s ease, background 0.15s ease;
}

.tp-yt-ctrl-btn:hover .tp-yt-badge {
  border-color: #ffffff;
  background: rgba(255, 255, 255, 0.12);
}

.tp-yt-ctrl-btn.is-active .tp-yt-badge {
  color: #38bdf8;
  border-color: #38bdf8;
  background: rgba(56, 189, 248, 0.14);
}

.tp-yt-ctrl-btn.is-active::after {
  content: '';
  position: absolute;
  bottom: 7px;
  left: 14px;
  right: 14px;
  height: 2.5px;
  border-radius: 2px;
  background: #38bdf8;
}

.tp-yt-ctrl-btn.is-loading::after {
  animation: tp-yt-bar-pulse 0.95s ease-in-out infinite;
}

@keyframes tp-yt-bar-pulse {
  0%, 100% { opacity: 0.25; }
  50% { opacity: 1; }
}

#tp-yt-sub-overlay {
  --tp-sub-bottom: 10%;
  --tp-sub-scale: 1;
  --tp-sub-bg-alpha: 0.72;
  position: absolute;
  left: 50%;
  bottom: var(--tp-sub-bottom);
  transform: translateX(-50%);
  width: max-content;
  max-width: 86%;
  z-index: 62;
  pointer-events: none;
  text-align: center;
  transition: margin-bottom 0.18s ease;
}

/* Gently lift subtitle when YouTube bottom progress/control bar is visible */
#movie_player:not(.ytp-autohide) #tp-yt-sub-overlay.tp-sub-lift-for-bar {
  margin-bottom: 42px;
}

.tp-yt-sub-box {
  pointer-events: auto;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 6px 14px;
  border-radius: 8px;
  background: rgba(8, 12, 20, var(--tp-sub-bg-alpha));
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28);
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
}

.tp-yt-sub-box[hidden] {
  display: none !important;
}

.tp-yt-sub-box:active {
  cursor: grabbing;
}

.tp-yt-sub-trans {
  color: #ffffff;
  font-size: calc(clamp(15px, 2.05vw, 26px) * var(--tp-sub-scale));
  font-weight: 500;
  line-height: 1.42;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85);
  word-break: break-word;
}

#movie_player.ytp-fullscreen .tp-yt-sub-trans {
  font-size: calc(clamp(20px, 2.35vw, 36px) * var(--tp-sub-scale));
}

.tp-yt-sub-trans.is-placeholder {
  opacity: 0.72;
  font-size: calc(clamp(13px, 1.7vw, 21px) * var(--tp-sub-scale));
}

.tp-yt-sub-orig {
  color: rgba(226, 232, 240, 0.9);
  font-size: calc(clamp(12px, 1.45vw, 19px) * var(--tp-sub-scale));
  font-weight: 400;
  line-height: 1.35;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85);
  word-break: break-word;
}

#movie_player.ytp-fullscreen .tp-yt-sub-orig {
  font-size: calc(clamp(15px, 1.65vw, 25px) * var(--tp-sub-scale));
}

.tp-yt-sub-orig[hidden] {
  display: none !important;
}

#tp-yt-sub-toast {
  position: absolute;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 65;
  padding: 6px 14px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.16);
  color: #f8fafc;
  font-size: 13px;
  font-weight: 500;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  pointer-events: none;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.3);
}

#tp-yt-sub-toast[hidden] {
  display: none !important;
}
`.trim();
