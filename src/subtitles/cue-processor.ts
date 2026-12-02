import type { SubtitleCue } from './types';

interface Json3Seg {
  utf8?: string;
  tOffsetMs?: number;
}

interface Json3Event {
  tStartMs?: number;
  dDurationMs?: number;
  aAppend?: number;
  segs?: Json3Seg[];
}

interface Json3Payload {
  events?: Json3Event[];
}

interface WordToken {
  text: string;
  startMs: number;
  endMs: number;
}

const SOUND_EFFECT_ONLY_REGEX = /^(\[[^\]]+\]|\([^)]+\)|♪+|♬+|\s)+$/i;
const SENTENCE_END_REGEX = /[.?!。？！]["')\]】」』]*$/;
const CLAUSE_BREAK_REGEX = /[,;:—–，；：]\s*$/;

/**
 * 连续对话时无缝衔接的最大间隔阈值：
 * 当下一句在当前句结束后 5 秒内（或距当前句开始 8 秒内）出现时，
 * 当前句保持显示直到下一句开始，完全消除“闪一下就消失”的空白断档。
 */
const SEAMLESS_GAP_AFTER_END_MS = 6000;
const SEAMLESS_SPAN_FROM_START_MS = 12000;

/**
 * 解析 YouTube 字幕数据（兼容 JSON3、srv3 XML、legacy transcript XML 以及标准 WebVTT），
 * 并针对自动语音识别（ASR）或词级滚动字幕做智能合句与无缝时间轴衔接。
 */
export function parseTrackPayload(raw: string, isAsr: boolean): SubtitleCue[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('{')) {
    return parseJson3(trimmed, isAsr);
  }
  if (trimmed.startsWith('WEBVTT')) {
    return parseWebVtt(trimmed);
  }
  if (trimmed.startsWith('<')) {
    return parseXmlTimedText(trimmed, isAsr);
  }
  return [];
}

function parseJson3(rawJson: string, isAsr: boolean): SubtitleCue[] {
  let parsed: Json3Payload;
  try {
    parsed = JSON.parse(rawJson) as Json3Payload;
  } catch {
    return [];
  }

  const events = parsed.events ?? [];
  if (events.length === 0) return [];

  // Auto-detect word-offset / roll-up tracks even when track.kind wasn't explicitly 'asr'
  const hasWordOffsets =
    isAsr ||
    events.some(
      (ev) =>
        ev.aAppend === 1 ||
        Boolean(ev.segs && ev.segs.some((s) => (s.tOffsetMs ?? 0) > 0)),
    );

  if (hasWordOffsets) {
    const tokens = extractAsrWordTokens(events);
    return mergeWordTokensIntoSentences(tokens);
  }

  const rawCues: Array<{ startMs: number; endMs: number; text: string }> = [];
  for (const ev of events) {
    if (!ev.segs || ev.tStartMs === undefined) continue;
    const text = cleanCueText(ev.segs.map((s) => s.utf8 ?? '').join(''));
    if (!text || SOUND_EFFECT_ONLY_REGEX.test(text)) continue;

    const startMs = Math.max(0, Math.round(ev.tStartMs));
    const rawDur = ev.dDurationMs && ev.dDurationMs > 0 ? ev.dDurationMs : 3500;
    const durMs = Math.max(minComfortDurationMs(text), Math.round(rawDur));
    rawCues.push({ startMs, endMs: startMs + durMs, text });
  }

  return finalizeHumanCues(rawCues);
}

function extractAsrWordTokens(events: Json3Event[]): WordToken[] {
  const tokens: WordToken[] = [];
  let globalMonotonicMs = 0;

  for (const ev of events) {
    if (!ev.segs || ev.tStartMs === undefined) continue;

    const baseStart = Math.max(0, Math.round(ev.tStartMs));
    const rawDur = ev.dDurationMs && ev.dDurationMs > 0 ? ev.dDurationMs : 4000;
    const eventEnd = baseStart + Math.max(1500, Math.round(rawDur));
    let runningOffsetMs = 0;

    for (const seg of ev.segs) {
      const raw = (seg.utf8 ?? '').replace(/\s+/g, ' ').trim();
      if (!raw || SOUND_EFFECT_ONLY_REGEX.test(raw)) continue;
      if (seg.tOffsetMs !== undefined && seg.tOffsetMs > runningOffsetMs) {
        runningOffsetMs = Math.round(seg.tOffsetMs);
      }
      const startMs = Math.max(globalMonotonicMs, baseStart + runningOffsetMs);
      globalMonotonicMs = startMs;
      tokens.push({
        text: raw,
        startMs,
        endMs: Math.max(startMs + 600, eventEnd),
      });
    }
  }

  return tokens;
}

/**
 * 将词级流重组为完整自然句，并保持舒适阅读停留时长直至下一句开始：
 * - 避免极短语气词（如 "Okay." / "Right."）单独闪现 0.5 秒，自动与紧随其后的正文合并；
 * - 遇到句末标点（且当前句已有足够长度或明显停顿）、长停顿（>= 1100ms）或长度上限时断句；
 * - 连续说话期间无缝延伸 endMs 至下一句 startMs，彻底杜绝字幕闪退与中间断档。
 */
export function mergeWordTokensIntoSentences(tokens: WordToken[]): SubtitleCue[] {
  if (tokens.length === 0) return [];

  const rawCues: Array<{ startMs: number; endMs: number; text: string }> = [];
  let bufWords: string[] = [];
  let segStartMs = 0;
  let maxEventEndMs = 0;
  let lastWordStartMs = 0;

  const flush = (nextStartMs?: number) => {
    if (bufWords.length === 0) return;
    const joined = joinTokensSmart(bufWords);
    if (joined && !SOUND_EFFECT_ONLY_REGEX.test(joined)) {
      const comfortEnd = segStartMs + minComfortDurationMs(joined);
      const naturalEnd = Math.max(comfortEnd, maxEventEndMs);
      const endMs =
        nextStartMs !== undefined
          ? Math.min(Math.max(naturalEnd, nextStartMs), nextStartMs)
          : naturalEnd;
      rawCues.push({
        startMs: segStartMs,
        endMs: Math.max(segStartMs + 1200, endMs),
        text: joined,
      });
    }
    bufWords = [];
    maxEventEndMs = 0;
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;

    if (bufWords.length > 0) {
      const pauseMs = tok.startMs - lastWordStartMs;
      const currentText = joinTokensSmart(bufWords);
      const currentDur = tok.startMs - segStartMs;

      const hitSpeechGap = pauseMs >= 1100 && currentText.length >= 14;
      const hitHardCap = currentText.length >= 115 || currentDur >= 7200;
      const hitSoftConjunction =
        currentText.length >= 76 &&
        /^(and|but|so|because|which|that|when|while|if|or)\b/i.test(tok.text);

      if (hitSpeechGap || hitHardCap || hitSoftConjunction) {
        flush(tok.startMs);
      }
    }

    if (bufWords.length === 0) {
      segStartMs = tok.startMs;
    }

    bufWords.push(tok.text);
    lastWordStartMs = tok.startMs;
    maxEventEndMs = Math.max(maxEventEndMs, tok.endMs);

    const updated = joinTokensSmart(bufWords);
    const nextTok = tokens[i + 1];
    const spanIfFlushed = nextTok ? nextTok.startMs - segStartMs : 3000;

    // Only split at sentence punctuation if the cue won't flash by in < 1.5s
    const readyForSentenceBreak =
      SENTENCE_END_REGEX.test(updated) &&
      (updated.length >= 18 || spanIfFlushed >= 1600);

    const readyForClauseBreak =
      updated.length >= 74 &&
      CLAUSE_BREAK_REGEX.test(updated) &&
      spanIfFlushed >= 1800;

    if (readyForSentenceBreak || readyForClauseBreak) {
      flush(nextTok?.startMs);
    }
  }

  flush();
  return indexAndBridgeGaps(rawCues, true);
}

function minComfortDurationMs(text: string): number {
  // At least 3.2s, scaling gently with sentence length up to 6.2s for comfortable bilingual reading
  return Math.max(3200, Math.min(6200, 2000 + text.length * 55));
}

function joinTokensSmart(words: string[]): string {
  let out = '';
  for (const w of words) {
    if (!out) {
      out = w;
      continue;
    }
    const prevLast = out[out.length - 1] ?? '';
    const currFirst = w[0] ?? '';
    const noSpace =
      /^[,.;:?!%)\]】」』，。！？；：]/.test(currFirst) ||
      (isCjkOrKana(prevLast) && isCjkOrKana(currFirst));
    out += noSpace ? w : ` ${w}`;
  }
  return cleanCueText(out);
}

function isCjkOrKana(ch: string): boolean {
  return /[\u3040-\u30FF\u3400-\u9FFF]/.test(ch);
}

function finalizeHumanCues(
  rawCues: Array<{ startMs: number; endMs: number; text: string }>,
): SubtitleCue[] {
  return indexAndBridgeGaps(rawCues, true);
}

/**
 * 排序、去重、消除重叠，并对连续台词做无缝停留衔接（Seamless Gap Bridging）：
 * - 当下一句台词在数秒内紧接着出现时，将当前句的 endMs 平滑延伸至 next.startMs，避免字幕频繁闪烁消失；
 * - 若遇到长时间纯音乐/空镜（间隔很大），则保留充足的舒适阅读时间后自然淡出。
 */
function indexAndBridgeGaps(
  items: Array<{ startMs: number; endMs: number; text: string }>,
  bridgeShortGaps: boolean,
): SubtitleCue[] {
  const sorted = items
    .filter((c) => c.text.trim().length > 0)
    .sort((a, b) => a.startMs - b.startMs);

  const deduped: Array<{ startMs: number; endMs: number; text: string }> = [];
  for (const curr of sorted) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.text === curr.text && curr.startMs <= prev.endMs + 400) {
      prev.endMs = Math.max(prev.endMs, curr.endMs);
      continue;
    }
    deduped.push({ ...curr });
  }

  const result: SubtitleCue[] = [];
  for (let i = 0; i < deduped.length; i++) {
    const curr = deduped[i]!;
    const next = deduped[i + 1];
    const comfortEnd = Math.max(curr.endMs, curr.startMs + minComfortDurationMs(curr.text));

    let endMs: number;
    if (next) {
      if (
        bridgeShortGaps &&
        (next.startMs - curr.endMs <= SEAMLESS_GAP_AFTER_END_MS ||
          next.startMs - curr.startMs <= SEAMLESS_SPAN_FROM_START_MS)
      ) {
        // Seamless hold right until the next sentence starts (zero blank flicker!)
        endMs = next.startMs;
      } else {
        endMs = Math.min(comfortEnd, next.startMs);
      }
      endMs = Math.max(curr.startMs + 300, Math.min(endMs, next.startMs));
    } else {
      endMs = comfortEnd;
    }

    const index = result.length;
    result.push({
      id: `cue-${index}`,
      index,
      startMs: curr.startMs,
      endMs,
      sourceText: curr.text,
    });
  }
  return result;
}

function parseXmlTimedText(xml: string, isAsr: boolean): SubtitleCue[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, 'text/xml');
  const rawCues: Array<{ startMs: number; endMs: number; text: string }> = [];

  // srv3 format: <p t="1200" d="3400"><s>word</s>...</p>
  const pNodes = Array.from(doc.querySelectorAll('p[t]'));
  if (pNodes.length > 0) {
    const hasWordTags = isAsr || pNodes.some((p) => p.querySelector('s[t]'));
    if (hasWordTags) {
      const tokens: WordToken[] = [];
      for (const p of pNodes) {
        const baseStart = Number(p.getAttribute('t') ?? 0);
        const rawDur = Number(p.getAttribute('d') ?? 0);
        const dur = rawDur > 0 ? rawDur : 4000;
        const eventEnd = baseStart + dur;
        const sNodes = Array.from(p.querySelectorAll('s'));
        if (sNodes.length > 0) {
          let runningOffsetMs = 0;
          for (const s of sNodes) {
            const raw = (s.textContent ?? '').trim();
            if (!raw || SOUND_EFFECT_ONLY_REGEX.test(raw)) continue;
            const rawAttr = s.getAttribute('t');
            if (rawAttr !== null && Number(rawAttr) > runningOffsetMs) {
              runningOffsetMs = Math.round(Number(rawAttr));
            }
            const startMs = baseStart + runningOffsetMs;
            tokens.push({
              text: raw,
              startMs,
              endMs: Math.max(startMs + 600, eventEnd),
            });
          }
        } else {
          const txt = cleanCueText(p.textContent ?? '');
          if (txt && !SOUND_EFFECT_ONLY_REGEX.test(txt)) {
            tokens.push({ text: txt, startMs: baseStart, endMs: eventEnd });
          }
        }
      }
      return mergeWordTokensIntoSentences(tokens);
    }

    for (const p of pNodes) {
      const startMs = Math.round(Number(p.getAttribute('t') ?? 0));
      const rawDur = Math.round(Number(p.getAttribute('d') ?? 0));
      const text = cleanCueText(p.textContent ?? '');
      if (text && !SOUND_EFFECT_ONLY_REGEX.test(text)) {
        const durMs = rawDur > 0 ? rawDur : minComfortDurationMs(text);
        rawCues.push({ startMs, endMs: startMs + durMs, text });
      }
    }
    return finalizeHumanCues(rawCues);
  }

  // Legacy format: <transcript><text start="1.24" dur="3.5">...</text></transcript>
  const textNodes = Array.from(doc.querySelectorAll('text[start]'));
  for (const node of textNodes) {
    const startMs = Math.round(Number(node.getAttribute('start') ?? 0) * 1000);
    const rawDur = Math.round(Number(node.getAttribute('dur') ?? 0) * 1000);
    const text = decodeHtmlEntities(cleanCueText(node.textContent ?? ''));
    if (text && !SOUND_EFFECT_ONLY_REGEX.test(text)) {
      const durMs = rawDur > 0 ? rawDur : minComfortDurationMs(text);
      rawCues.push({ startMs, endMs: startMs + durMs, text });
    }
  }
  return finalizeHumanCues(rawCues);
}

function parseWebVtt(vtt: string): SubtitleCue[] {
  const blocks = vtt.replace(/\r\n/g, '\n').split(/\n\n+/);
  const rawCues: Array<{ startMs: number; endMs: number; text: string }> = [];

  for (const block of blocks) {
    const lines = block.trim().split('\n');
    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;
    const timeLine = lines[timeLineIdx]!;
    const [startStr, endStr] = timeLine.split('-->').map((s) => s.trim().split(' ')[0] ?? '');
    const startMs = parseVttTimestamp(startStr ?? '');
    const endMs = parseVttTimestamp(endStr ?? '');
    if (startMs === null || endMs === null) continue;

    const text = cleanCueText(
      lines
        .slice(timeLineIdx + 1)
        .join(' ')
        .replace(/<[^>]+>/g, ''),
    );
    if (text && !SOUND_EFFECT_ONLY_REGEX.test(text)) {
      rawCues.push({ startMs, endMs, text });
    }
  }

  return finalizeHumanCues(rawCues);
}

function parseVttTimestamp(ts: string): number | null {
  const parts = ts.split(':');
  if (parts.length < 2) return null;
  const secParts = (parts[parts.length - 1] ?? '').split(/[.,]/);
  const secs = Number(secParts[0] ?? 0);
  const ms = Number((secParts[1] ?? '0').padEnd(3, '0').slice(0, 3));
  const mins = Number(parts[parts.length - 2] ?? 0);
  const hours = parts.length >= 3 ? Number(parts[0] ?? 0) : 0;
  if ([hours, mins, secs, ms].some((n) => !Number.isFinite(n))) return null;
  return ((hours * 3600 + mins * 60 + secs) * 1000) + ms;
}

function cleanCueText(input: string): string {
  return input
    .replace(/\u200B/g, '')
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export function alignOfficialBilingualCues(
  targetCues: SubtitleCue[],
  sourceCues?: SubtitleCue[],
): SubtitleCue[] {
  return targetCues.map((tCue, idx) => {
    let matchedSource = '';
    if (sourceCues && sourceCues.length > 0) {
      const overlapping = sourceCues.filter((sCue) => {
        const overlapStart = Math.max(tCue.startMs, sCue.startMs);
        const overlapEnd = Math.min(tCue.endMs, sCue.endMs);
        const overlap = overlapEnd - overlapStart;
        const minDur = Math.max(
          1,
          Math.min(tCue.endMs - tCue.startMs, sCue.endMs - sCue.startMs),
        );
        return overlap >= 220 || overlap / minDur >= 0.35;
      });
      matchedSource = overlapping.map((s) => s.sourceText).join(' ');
    }

    return {
      id: `off-${idx}`,
      index: idx,
      startMs: tCue.startMs,
      endMs: tCue.endMs,
      sourceText: matchedSource,
      translatedText: tCue.sourceText,
      isOfficialTarget: true,
    };
  });
}

/**
 * 二分查找当前播放毫秒数命中的字幕项（左闭右开 [startMs, endMs)，无缝衔接边界零闪烁）。
 */
export function findActiveCue(
  cues: SubtitleCue[],
  timeMs: number,
): SubtitleCue | null {
  let lo = 0;
  let hi = cues.length - 1;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const cue = cues[mid]!;
    if (timeMs < cue.startMs) {
      hi = mid - 1;
    } else if (timeMs >= cue.endMs) {
      lo = mid + 1;
    } else {
      return cue;
    }
  }
  return null;
}
