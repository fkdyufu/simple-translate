import type { YouTubeCaptionTrack } from './types';

export type TrackSelectionResult =
  | { strategy: 'none' }
  | {
      strategy: 'official-target';
      targetTrack: YouTubeCaptionTrack;
      sourceTrack?: YouTubeCaptionTrack;
    }
  | {
      strategy: 'already-target';
      targetTrack: YouTubeCaptionTrack;
    }
  | {
      strategy: 'llm-translate';
      sourceTrack: YouTubeCaptionTrack;
    };

export function isAsrTrack(track: YouTubeCaptionTrack): boolean {
  return track.kind === 'asr' || Boolean(track.vssId?.startsWith('a.'));
}

/**
 * 判断字幕轨语言代码是否匹配用户的目标语言。
 */
export function matchesTargetLanguage(
  languageCode: string,
  targetLang: string,
): 'exact' | 'fallback' | false {
  const code = languageCode.trim().toLowerCase();
  const target = targetLang.trim().toLowerCase();

  // Simplified Chinese
  if (
    target.includes('简体') ||
    target === '中文' ||
    target === 'zh' ||
    target === 'zh-cn' ||
    target === 'zh-hans'
  ) {
    if (
      code === 'zh-hans' ||
      code === 'zh-cn' ||
      code === 'zh-sg' ||
      code === 'zh'
    ) {
      return 'exact';
    }
    if (code === 'zh-hant' || code === 'zh-tw' || code === 'zh-hk') {
      return 'fallback';
    }
    return false;
  }

  // Traditional Chinese
  if (
    target.includes('繁體') ||
    target.includes('繁体') ||
    target === 'zh-tw' ||
    target === 'zh-hant'
  ) {
    if (code === 'zh-hant' || code === 'zh-tw' || code === 'zh-hk') {
      return 'exact';
    }
    if (code === 'zh-hans' || code === 'zh-cn' || code === 'zh') {
      return 'fallback';
    }
    return false;
  }

  if (target.includes('英') || target.includes('english') || target === 'en') {
    return code === 'en' || code.startsWith('en-') ? 'exact' : false;
  }

  if (target.includes('日') || target.includes('japanese') || target === 'ja') {
    return code === 'ja' || code.startsWith('ja-') ? 'exact' : false;
  }

  if (
    target.includes('韩') ||
    target.includes('韓') ||
    target.includes('korean') ||
    target === 'ko'
  ) {
    return code === 'ko' || code.startsWith('ko-') ? 'exact' : false;
  }

  return code === target ? 'exact' : false;
}

/**
 * 根据用户偏好挑选字幕轨：
 * 1. 若开启 preferHumanTarget 且存在创作者上传的「人工目标语言字幕」（非 ASR），直接优先采用（零 Token 消耗），
 *    同时若存在外文原轨也一并返回以便双语对照展示；
 * 2. 若视频仅有目标语言的自动识别轨（即原视频本身就是中文视频），直接展示该轨；
 * 3. 否则挑选最佳外文原轨（优先人工 CC 外文轨，其次自动识别 ASR 轨）交由大模型滑动窗口翻译。
 */
export function selectSubtitleTracks(
  tracks: YouTubeCaptionTrack[],
  targetLang: string,
  preferHumanTarget: boolean,
): TrackSelectionResult {
  if (tracks.length === 0) {
    return { strategy: 'none' };
  }

  const humanTracks = tracks.filter((t) => !isAsrTrack(t));
  const foreignTracks = tracks.filter(
    (t) => !matchesTargetLanguage(t.languageCode, targetLang),
  );

  // Pick best foreign source track (prefer human non-ASR track, prioritize original or English)
  const bestForeignTrack = pickBestSourceTrack(foreignTracks);

  if (preferHumanTarget) {
    const exactHumanTarget = humanTracks.find(
      (t) => matchesTargetLanguage(t.languageCode, targetLang) === 'exact',
    );
    const fallbackHumanTarget = humanTracks.find(
      (t) => matchesTargetLanguage(t.languageCode, targetLang) === 'fallback',
    );
    const chosenHumanTarget = exactHumanTarget ?? fallbackHumanTarget;

    if (chosenHumanTarget) {
      return {
        strategy: 'official-target',
        targetTrack: chosenHumanTarget,
        sourceTrack: bestForeignTrack,
      };
    }
  }

  if (!bestForeignTrack) {
    const anyTarget = tracks[0];
    return anyTarget
      ? { strategy: 'already-target', targetTrack: anyTarget }
      : { strategy: 'none' };
  }

  return {
    strategy: 'llm-translate',
    sourceTrack: bestForeignTrack,
  };
}

function pickBestSourceTrack(
  foreignTracks: YouTubeCaptionTrack[],
): YouTubeCaptionTrack | undefined {
  if (foreignTracks.length === 0) return undefined;

  const humanForeign = foreignTracks.filter((t) => !isAsrTrack(t));
  if (humanForeign.length > 0) {
    // Prefer English if multiple human tracks exist, otherwise keep creator's primary first track
    const enHuman = humanForeign.find(
      (t) => t.languageCode === 'en' || t.languageCode.startsWith('en-'),
    );
    return enHuman ?? humanForeign[0];
  }

  // Only ASR tracks available
  const enAsr = foreignTracks.find(
    (t) => t.languageCode === 'en' || t.languageCode.startsWith('en-'),
  );
  return enAsr ?? foreignTracks[0];
}
