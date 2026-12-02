import type { TranslationUnit } from './types';

export interface PageObserverCallbacks {
  onUnitsVisible: (units: TranslationUnit[]) => void;
  onSubtreeAdded: (nodes: HTMLElement[]) => void;
}

const PURE_NUMERIC_TICK_REGEX = /^[+\-$€£¥%#vV]?\d[\d.,:\-/\s%kKmMbBgGtT]*$/;

const IGNORED_MUTATION_ANCESTOR =
  '[data-tp-injected], [data-tp-injected-ui], script, style, noscript, svg, video, audio, #movie_player';

/**
 * 结合 IntersectionObserver（视口预加载）与防抖 MutationObserver（SPA/无限滚动/异步文本绑定）。
 * 自动过滤插件自身注入的 DOM 节点，避免触发死循环扫描。
 */
export class PageObserver {
  private intersection: IntersectionObserver | null = null;
  private mutation: MutationObserver | null = null;
  private readonly elementUnits = new Map<HTMLElement, TranslationUnit[]>();
  private readonly pendingAdded = new Set<HTMLElement>();
  private mutationTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly callbacks: PageObserverCallbacks) {}

  start(root: HTMLElement): void {
    this.stop();

    if (typeof IntersectionObserver !== 'undefined') {
      this.intersection = new IntersectionObserver(
        (entries) => {
          const visibleUnits: TranslationUnit[] = [];
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target as HTMLElement;
            const units = this.elementUnits.get(el);
            if (units && units.length > 0) {
              visibleUnits.push(...units);
              this.elementUnits.delete(el);
            }
            this.intersection?.unobserve(el);
          }
          if (visibleUnits.length > 0) {
            this.callbacks.onUnitsVisible(visibleUnits);
          }
        },
        {
          rootMargin: '420px 0px',
          threshold: 0,
        },
      );
    }

    if (typeof MutationObserver !== 'undefined') {
      const queueCandidate = (el: HTMLElement | null) => {
        if (!el) return;
        if (
          el.hasAttribute('data-tp-injected') ||
          el.hasAttribute('data-tp-injected-ui') ||
          el.id === 'tp-global-style' ||
          el.id === 'tp-site-style' ||
          el.closest(IGNORED_MUTATION_ANCESTOR)
        ) {
          return;
        }
        this.pendingAdded.add(el);
      };

      this.mutation = new MutationObserver((records) => {
        for (const record of records) {
          if (record.type === 'childList') {
            for (const added of Array.from(record.addedNodes)) {
              if (added.nodeType === Node.ELEMENT_NODE) {
                queueCandidate(added as HTMLElement);
              } else if (
                added.nodeType === Node.TEXT_NODE &&
                (added.nodeValue ?? '').trim().length >= 2
              ) {
                queueCandidate(added.parentElement);
              }
            }
          } else if (record.type === 'characterData') {
            const parent = record.target.parentElement;
            if (!parent) continue;
            const val = (record.target.nodeValue ?? '').trim();
            const isTranslatedHost = Boolean(
              parent.closest('[data-tp-host], [data-tp-source-after]'),
            );
            if (
              isTranslatedHost ||
              (val.length >= 2 && !PURE_NUMERIC_TICK_REGEX.test(val))
            ) {
              queueCandidate(parent);
            }
          } else if (
            record.type === 'attributes' &&
            record.target instanceof HTMLElement &&
            !record.target.hidden
          ) {
            queueCandidate(record.target);
          }
        }

        if (this.pendingAdded.size > 0 && !this.mutationTimer) {
          this.mutationTimer = setTimeout(() => {
            this.mutationTimer = null;
            const connected = Array.from(this.pendingAdded).filter(
              (n) => n.isConnected,
            );
            const connectedSet = new Set<Element>(connected);
            const deduped = connected.filter(
              (n) => !hasAncestorInSet(n, connectedSet),
            );
            this.pendingAdded.clear();
            if (deduped.length > 0) {
              this.callbacks.onSubtreeAdded(deduped);
            }
          }, 220);
        }
      });

      this.mutation.observe(root, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['hidden'],
      });
    }
  }

  observeUnits(units: TranslationUnit[]): void {
    if (!this.intersection) {
      if (units.length > 0) {
        this.callbacks.onUnitsVisible(units);
      }
      return;
    }

    for (const unit of units) {
      const list = this.elementUnits.get(unit.element);
      if (list) {
        list.push(unit);
      } else {
        this.elementUnits.set(unit.element, [unit]);
        this.intersection.observe(unit.element);
      }
    }
  }

  stop(): void {
    if (this.intersection) {
      this.intersection.disconnect();
      this.intersection = null;
    }
    if (this.mutation) {
      this.mutation.disconnect();
      this.mutation = null;
    }
    if (this.mutationTimer) {
      clearTimeout(this.mutationTimer);
      this.mutationTimer = null;
    }
    this.elementUnits.clear();
    this.pendingAdded.clear();
  }
}

function hasAncestorInSet(el: Element, set: Set<Element>): boolean {
  let curr = el.parentElement;
  while (curr) {
    if (set.has(curr)) return true;
    curr = curr.parentElement;
  }
  return false;
}
