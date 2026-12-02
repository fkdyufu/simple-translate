import type { DisplayMode } from './types';

export interface EdgeCapsuleCallbacks {
  onToggle: () => void;
  onToggleDisplayMode: () => void;
  onHideForSite: () => void;
  onPositionChange: (topPercent: number) => void;
}

export interface EdgeCapsuleState {
  active: boolean;
  loading: boolean;
  displayMode: DisplayMode;
}

const HOST_ID = 'tp-capsule-host';

/**
 * 极简贴边微胶囊（Shadow DOM 样式完全隔离）：
 * - 平时紧贴屏幕右边缘，露出清晰但克制的「· 译」微胶囊；
 * - 左键单击 1 下立即切换「译 / 原文」，按住上下拖拽可调整并记忆高度；
 * - 右键点击可快速切换「双语对照 / 仅显示译文」或「在此网站隐藏悬浮标」。
 */
export class EdgeCapsule {
  private host: HTMLElement | null = null;
  private pill: HTMLElement | null = null;
  private labelEl: HTMLElement | null = null;
  private modeSwitchBtn: HTMLElement | null = null;
  private contextMenuEl: HTMLElement | null = null;

  private visible = false;
  private topPercent = 62;
  private state: EdgeCapsuleState = {
    active: false,
    loading: false,
    displayMode: 'bilingual',
  };

  private dragging = false;
  private dragMoved = false;
  private dragStartY = 0;
  private dragStartPercent = 62;

  constructor(
    private readonly doc: Document,
    private readonly callbacks: EdgeCapsuleCallbacks,
  ) {}

  setTopPercent(percent: number): void {
    this.topPercent = clamp(percent, 8, 92);
    if (this.host) {
      this.host.style.setProperty('top', `${this.topPercent}%`, 'important');
    }
  }

  setState(next: EdgeCapsuleState): void {
    this.state = next;
    this.syncStateDom();
  }

  show(): void {
    this.ensureMounted();
    this.visible = true;
    if (this.host) {
      this.host.style.setProperty('display', 'block', 'important');
    }
    this.syncStateDom();
  }

  hide(): void {
    this.visible = false;
    this.closeContextMenu();
    if (this.host) {
      this.host.style.setProperty('display', 'none', 'important');
    }
  }

  isVisible(): boolean {
    return this.visible;
  }

  /**
   * 当扩展在后台重新加载、当前页面尚未刷新时，将微标平滑切换为「请刷新」提示。
   */
  markStale(): void {
    this.ensureMounted();
    this.visible = true;
    if (this.host) {
      this.host.style.setProperty('display', 'block', 'important');
    }
    this.pill?.classList.remove('is-active', 'is-loading');
    if (this.labelEl) {
      this.labelEl.textContent = '请刷新';
    }
    this.pill?.setAttribute('title', '插件已更新，请按 F5 刷新当前页面后使用');
  }

  destroy(): void {
    this.host?.remove();
    this.host = null;
    this.pill = null;
    this.labelEl = null;
    this.modeSwitchBtn = null;
    this.contextMenuEl = null;
    this.visible = false;
  }

  private ensureMounted(): void {
    if (this.host && this.host.isConnected) return;

    const existing = this.doc.getElementById(HOST_ID);
    existing?.remove();

    const host = this.doc.createElement('div');
    host.id = HOST_ID;
    host.setAttribute('data-tp-injected-ui', '1');
    host.setAttribute('translate', 'no');
    host.className = 'notranslate';

    host.style.setProperty('position', 'fixed', 'important');
    host.style.setProperty('right', '0px', 'important');
    host.style.setProperty('top', `${this.topPercent}%`, 'important');
    host.style.setProperty('transform', 'translateY(-50%)', 'important');
    host.style.setProperty('z-index', '2147483646', 'important');
    host.style.setProperty('pointer-events', 'none', 'important');
    host.style.setProperty('margin', '0', 'important');
    host.style.setProperty('padding', '0', 'important');
    host.style.setProperty('border', 'none', 'important');
    host.style.setProperty('background', 'transparent', 'important');
    host.style.setProperty('display', 'none', 'important');

    const shadow = host.attachShadow({ mode: 'open' });

    const style = this.doc.createElement('style');
    style.textContent = CAPSULE_STYLES;
    shadow.appendChild(style);

    const wrapper = this.doc.createElement('div');
    wrapper.className = 'tp-cap-wrap';

    const pill = this.doc.createElement('div');
    pill.className = 'tp-cap-pill';
    pill.setAttribute('role', 'button');
    pill.setAttribute('tabindex', '0');
    pill.setAttribute(
      'title',
      '左键：翻译 / 原文 (Alt+A)\n右键：切换「双语 / 仅译文」\n按住上下拖动可调整高度',
    );
    pill.setAttribute('aria-label', '切换网页翻译');

    const edgeDot = this.doc.createElement('span');
    edgeDot.className = 'tp-cap-dot';

    const label = this.doc.createElement('span');
    label.className = 'tp-cap-label';
    label.textContent = '译';

    const closeBtn = this.doc.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'tp-cap-close';
    closeBtn.title = '在此网站隐藏悬浮标';
    closeBtn.setAttribute('aria-label', '在此网站隐藏悬浮标');
    closeBtn.textContent = '×';

    pill.append(edgeDot, label, closeBtn);

    const menu = this.doc.createElement('div');
    menu.className = 'tp-cap-menu';
    menu.hidden = true;

    const switchModeBtn = this.doc.createElement('button');
    switchModeBtn.type = 'button';
    switchModeBtn.className = 'tp-cap-menu-item';
    switchModeBtn.textContent = '切换为：仅显示译文';

    const hideSiteBtn = this.doc.createElement('button');
    hideSiteBtn.type = 'button';
    hideSiteBtn.className = 'tp-cap-menu-item';
    hideSiteBtn.textContent = '在此网站隐藏悬浮标';

    menu.append(switchModeBtn, hideSiteBtn);
    wrapper.append(menu, pill);
    shadow.appendChild(wrapper);

    pill.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if ((e.target as HTMLElement)?.closest('.tp-cap-close')) return;
      this.closeContextMenu();
      this.dragging = true;
      this.dragMoved = false;
      this.dragStartY = e.clientY;
      this.dragStartPercent = this.topPercent;
      try {
        pill.setPointerCapture(e.pointerId);
      } catch {
        // Ignore in synthetic test environments
      }
    });

    pill.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      const dy = e.clientY - this.dragStartY;
      if (!this.dragMoved && Math.abs(dy) > 4) {
        this.dragMoved = true;
        pill.classList.add('is-dragging');
      }
      if (this.dragMoved) {
        const vh = Math.max(window.innerHeight || 800, 200);
        const deltaPercent = (dy / vh) * 100;
        this.setTopPercent(this.dragStartPercent + deltaPercent);
      }
    });

    const finishPointer = (e: PointerEvent, triggerClick: boolean) => {
      if (!this.dragging) return;
      this.dragging = false;
      pill.classList.remove('is-dragging');
      try {
        if (pill.hasPointerCapture?.(e.pointerId)) {
          pill.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
      if (this.dragMoved) {
        this.dragMoved = false;
        this.callbacks.onPositionChange(Math.round(this.topPercent * 10) / 10);
      } else if (triggerClick) {
        this.callbacks.onToggle();
      }
    };

    pill.addEventListener('pointerup', (e) => finishPointer(e, true));
    pill.addEventListener('pointercancel', (e) => finishPointer(e, false));

    pill.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        this.callbacks.onToggle();
      }
    });

    closeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.closeContextMenu();
      this.callbacks.onHideForSite();
    });

    pill.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      menu.hidden = !menu.hidden;
    });

    switchModeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.closeContextMenu();
      this.callbacks.onToggleDisplayMode();
    });

    hideSiteBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.closeContextMenu();
      this.callbacks.onHideForSite();
    });

    this.doc.addEventListener(
      'pointerdown',
      (e) => {
        if (menu.hidden) return;
        if (e.target === host) return;
        this.closeContextMenu();
      },
      { passive: true },
    );

    (this.doc.body || this.doc.documentElement).appendChild(host);
    this.host = host;
    this.pill = pill;
    this.labelEl = label;
    this.modeSwitchBtn = switchModeBtn;
    this.contextMenuEl = menu;
    this.syncStateDom();
  }

  private closeContextMenu(): void {
    if (this.contextMenuEl) {
      this.contextMenuEl.hidden = true;
    }
  }

  private syncStateDom(): void {
    if (!this.pill || !this.labelEl) return;
    this.pill.classList.toggle('is-active', this.state.active);
    this.pill.classList.toggle('is-loading', this.state.loading);

    if (this.state.loading) {
      this.labelEl.textContent = '译中';
    } else if (this.state.active) {
      this.labelEl.textContent = '原文';
    } else {
      this.labelEl.textContent = '译';
    }

    if (this.modeSwitchBtn) {
      this.modeSwitchBtn.textContent =
        this.state.displayMode === 'translatedOnly'
          ? '切换为：双语对照 (Alt+S)'
          : '切换为：仅显示译文 (Alt+S)';
    }
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

const CAPSULE_STYLES = `
.tp-cap-wrap {
  position: relative;
  display: flex;
  align-items: center;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  user-select: none;
  -webkit-user-select: none;
}

.tp-cap-pill {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 8px 0 10px;
  border-radius: 999px 0 0 999px;
  background: rgba(15, 23, 42, 0.84);
  color: #f8fafc;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-right: none;
  box-shadow: -2px 4px 12px rgba(15, 23, 42, 0.22);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  cursor: pointer;
  opacity: 0.82;
  transform: translateX(22px);
  transition: transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1),
              opacity 0.18s ease,
              background 0.18s ease;
  touch-action: none;
}

.tp-cap-pill.is-active {
  background: rgba(2, 132, 199, 0.92);
  border-color: rgba(186, 230, 253, 0.45);
  opacity: 0.95;
}

.tp-cap-pill:hover,
.tp-cap-pill:focus-visible,
.tp-cap-pill.is-dragging {
  opacity: 1;
  transform: translateX(0);
}

.tp-cap-pill.is-dragging {
  cursor: grabbing;
  transition: opacity 0.12s ease;
}

.tp-cap-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: #38bdf8;
  flex-shrink: 0;
  transition: background 0.18s ease, transform 0.18s ease;
}

.tp-cap-pill.is-active .tp-cap-dot {
  background: #ffffff;
}

.tp-cap-pill.is-loading .tp-cap-dot {
  background: #7dd3fc;
  animation: tp-cap-breathe 0.9s ease-in-out infinite;
}

@keyframes tp-cap-breathe {
  0%, 100% { opacity: 0.35; transform: scale(0.8); }
  50% { opacity: 1; transform: scale(1.35); }
}

.tp-cap-label {
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1;
  white-space: nowrap;
}

.tp-cap-close {
  all: unset;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  margin-left: 2px;
  border-radius: 999px;
  font-size: 13px;
  line-height: 1;
  opacity: 0.65;
  cursor: pointer;
  transition: opacity 0.14s ease, background 0.14s ease;
}

.tp-cap-close:hover {
  opacity: 1;
  background: rgba(255, 255, 255, 0.22);
}

.tp-cap-menu {
  pointer-events: auto;
  position: absolute;
  right: calc(100% + 6px);
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  gap: 2px;
  background: rgba(15, 23, 42, 0.95);
  color: #f8fafc;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 8px;
  padding: 4px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
  white-space: nowrap;
}

.tp-cap-menu[hidden] {
  display: none !important;
}

.tp-cap-menu-item {
  all: unset;
  display: block;
  padding: 6px 10px;
  border-radius: 5px;
  font-size: 12px;
  cursor: pointer;
}

.tp-cap-menu-item:hover {
  background: rgba(56, 189, 248, 0.22);
}
`.trim();
