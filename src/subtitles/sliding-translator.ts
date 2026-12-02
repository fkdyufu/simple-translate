import type { SubtitleCue } from './types';

export interface SubtitleBatchJob {
  cues: SubtitleCue[];
  contextHint: string;
}

export interface SlidingTranslatorOptions {
  cues: SubtitleCue[];
  videoTitle: string;
  lookaheadMs: number;
  onResetInFlight?: () => void;
  onDispatchBatch: (job: SubtitleBatchJob, generation: number) => void;
}

const URGENT_BATCH_SIZE = 3;
const NORMAL_BATCH_SIZE = 10;
const REFILL_THRESHOLD_MS = 45_000;

/**
 * 滑动时间窗口字幕预翻译调度器：
 * - 仅提前预翻当前播放时间往后 lookaheadMs（默认 ~105 秒）内的字幕，不浪费未观看段落的 Token；
 * - 刚开启或拖动进度条后，首包优先拆出 3 句微批次极速流式返回（约 0.5 秒上屏），后续按 10 句成批预翻；
 * - 当剩余已预翻缓冲低于 45 秒时自动续接下一窗口，全程无缝零卡顿。
 */
export class SlidingSubtitleTranslator {
  private readonly cues: SubtitleCue[];
  private readonly cueById = new Map<string, SubtitleCue>();
  private readonly inFlightIds = new Set<string>();
  private readonly failedIds = new Set<string>();
  private lookaheadMs: number;
  private generation = 0;

  constructor(private readonly options: SlidingTranslatorOptions) {
    this.cues = options.cues;
    this.lookaheadMs = Math.max(45_000, options.lookaheadMs);
    for (const cue of this.cues) {
      this.cueById.set(cue.id, cue);
    }
  }

  setLookaheadMs(ms: number): void {
    this.lookaheadMs = Math.max(45_000, ms);
  }

  getGeneration(): number {
    return this.generation;
  }

  /**
   * 播放进度更新时调用：检查当前窗口缓冲并在需要时派发预翻译批次。
   */
  tick(currentTimeMs: number, forceImmediate = false): void {
    if (this.cues.length === 0) return;

    const windowStart = Math.max(0, currentTimeMs - 1500);
    const windowEnd = currentTimeMs + this.lookaheadMs;

    const candidates: SubtitleCue[] = [];
    let firstNeededStartMs: number | null = null;

    for (const cue of this.cues) {
      if (cue.endMs < windowStart) continue;
      if (cue.startMs > windowEnd) break;

      if (
        cue.translatedText === undefined &&
        !cue.isOfficialTarget &&
        !this.inFlightIds.has(cue.id) &&
        !this.failedIds.has(cue.id)
      ) {
        if (firstNeededStartMs === null) {
          firstNeededStartMs = cue.startMs;
        }
        candidates.push(cue);
      }
    }

    if (candidates.length === 0 || firstNeededStartMs === null) {
      return;
    }

    // Only dispatch when buffer ahead is below 45s (or forced on start / seek)
    if (!forceImmediate && firstNeededStartMs - currentTimeMs > REFILL_THRESHOLD_MS) {
      return;
    }

    let offset = 0;
    const firstCue = candidates[0]!;
    const needsUrgentStart = firstCue.startMs <= currentTimeMs + 9000;

    if (needsUrgentStart) {
      const urgentSlice = candidates.slice(0, URGENT_BATCH_SIZE);
      this.dispatchSlice(urgentSlice);
      offset = urgentSlice.length;
    }

    while (offset < candidates.length) {
      const slice = candidates.slice(offset, offset + NORMAL_BATCH_SIZE);
      this.dispatchSlice(slice);
      offset += slice.length;
    }
  }

  /**
   * 用户拖动进度条跳转时调用：若新位置尚未翻译，取消旧位置的远端排队请求并立即预翻新窗口。
   */
  onSeek(newTimeMs: number): boolean {
    const windowStart = Math.max(0, newTimeMs - 1000);
    const immediateNeed = this.cues.some(
      (c) =>
        c.endMs >= windowStart &&
        c.startMs <= newTimeMs + 12_000 &&
        c.translatedText === undefined &&
        !c.isOfficialTarget,
    );

    if (immediateNeed) {
      // Reset in-flight tracking and abort old far-away port requests BEFORE dispatching new window
      this.generation++;
      this.inFlightIds.clear();
      this.failedIds.clear();
      this.options.onResetInFlight?.();
      this.tick(newTimeMs, true);
      return true;
    }

    this.tick(newTimeMs, false);
    return false;
  }

  applyDelta(cueId: string, text: string): void {
    const cue = this.cueById.get(cueId);
    if (!cue) return;
    cue.translatedText = cleanSubtitleTranslation(text);
  }

  applyDone(cueId: string, text: string): void {
    const cue = this.cueById.get(cueId);
    this.inFlightIds.delete(cueId);
    if (!cue) return;
    cue.translatedText = cleanSubtitleTranslation(text);
  }

  applyError(cueId: string): void {
    this.inFlightIds.delete(cueId);
    this.failedIds.add(cueId);
  }

  hasPendingWork(): boolean {
    return this.inFlightIds.size > 0;
  }

  private dispatchSlice(slice: SubtitleCue[]): void {
    if (slice.length === 0) return;
    for (const c of slice) {
      this.inFlightIds.add(c.id);
    }

    const firstIdx = slice[0]!.index;
    const prevLines: string[] = [];
    for (let i = Math.max(0, firstIdx - 2); i < firstIdx; i++) {
      const prev = this.cues[i];
      if (prev) prevLines.push(prev.sourceText);
    }

    const contextParts = [
      `YouTube 视频字幕翻译（视频标题：${this.options.videoTitle || '未知'}）。`,
      '要求：译文符合自然流畅的视频字幕口语习惯，简练紧凑，句末不要加多余的句号。',
    ];
    if (prevLines.length > 0) {
      contextParts.push(`紧邻上文参考（仅供衔接语境，勿输出）：${prevLines.join(' / ')}`);
    }

    this.options.onDispatchBatch(
      {
        cues: slice,
        contextHint: contextParts.join(' '),
      },
      this.generation,
    );
  }
}

function cleanSubtitleTranslation(text: string): string {
  return text
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/[。．]$/, '')
    .trim();
}
