import type { TranslationUnit } from './types';

export interface BatcherOptions {
  windowMs?: number;
  maxItems: number;
  maxChars: number;
  onBatch: (units: TranslationUnit[]) => void;
}

/**
 * 视口段落微批聚合器：
 * 在短时间窗口内收集进入视口的段落，按文档自上而下顺序切分为尺寸合理的批次派发。
 */
export class ViewportBatcher {
  private pending: TranslationUnit[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private cleared = false;
  private readonly windowMs: number;
  private maxItems: number;
  private maxChars: number;
  private readonly onBatch: (units: TranslationUnit[]) => void;

  constructor(options: BatcherOptions) {
    this.windowMs = options.windowMs ?? 80;
    this.maxItems = Math.max(1, options.maxItems);
    this.maxChars = Math.max(200, options.maxChars);
    this.onBatch = options.onBatch;
  }

  updateLimits(maxItems: number, maxChars: number): void {
    this.maxItems = Math.max(1, maxItems);
    this.maxChars = Math.max(200, maxChars);
  }

  enqueue(unit: TranslationUnit): void {
    this.cleared = false;
    this.pending.push(unit);
    if (this.pending.length >= this.maxItems) {
      this.flush();
      return;
    }
    if (!this.timer) {
      this.timer = setTimeout(() => this.flush(), this.windowMs);
    }
  }

  flush(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.pending.length === 0) return;

    this.cleared = false;
    // Sort in natural top-to-bottom DOM reading order so top paragraphs stream first
    const queue = this.pending.splice(0, this.pending.length).sort(compareUnitOrder);

    let current: TranslationUnit[] = [];
    let currentChars = 0;

    for (const unit of queue) {
      if (this.cleared) return;
      const len = unit.sourceText.length;
      if (
        current.length > 0 &&
        (current.length >= this.maxItems || currentChars + len > this.maxChars)
      ) {
        this.onBatch(current);
        if (this.cleared) return;
        current = [];
        currentChars = 0;
      }
      current.push(unit);
      currentChars += len;
    }

    if (!this.cleared && current.length > 0) {
      this.onBatch(current);
    }
  }

  clear(): void {
    this.cleared = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.pending = [];
  }
}

function compareUnitOrder(a: TranslationUnit, b: TranslationUnit): number {
  if (a.element === b.element) return 0;
  try {
    const pos = a.element.compareDocumentPosition(b.element);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
  } catch {
    // Ignore detached nodes
  }
  return 0;
}
