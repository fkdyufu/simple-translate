import { describe, expect, it } from 'vitest';
import {
  alignOfficialBilingualCues,
  findActiveCue,
  parseTrackPayload,
} from '@/subtitles/cue-processor';
import { SlidingSubtitleTranslator } from '@/subtitles/sliding-translator';
import { selectSubtitleTracks } from '@/subtitles/track-selector';
import type { SubtitleCue, YouTubeCaptionTrack } from '@/subtitles/types';
import { YouTubePlayerUI } from '@/subtitles/youtube-ui';

describe('YouTube track selector', () => {
  it('prefers creator-uploaded human Chinese track (0 tokens) while keeping English track for bilingual', () => {
    const tracks: YouTubeCaptionTrack[] = [
      { baseUrl: 'https://yt/en', languageCode: 'en', name: 'English' },
      { baseUrl: 'https://yt/zh', languageCode: 'zh-Hans', name: 'Chinese (Simplified)' },
      { baseUrl: 'https://yt/a-en', languageCode: 'en', kind: 'asr', vssId: 'a.en' },
    ];

    const res = selectSubtitleTracks(tracks, '简体中文', true);
    expect(res.strategy).toBe('official-target');
    if (res.strategy === 'official-target') {
      expect(res.targetTrack.languageCode).toBe('zh-Hans');
      expect(res.sourceTrack?.languageCode).toBe('en');
    }
  });

  it('uses LLM translation on human foreign track when no human Chinese track exists', () => {
    const tracks: YouTubeCaptionTrack[] = [
      { baseUrl: 'https://yt/a-en', languageCode: 'en', kind: 'asr', vssId: 'a.en' },
      { baseUrl: 'https://yt/en', languageCode: 'en-US', name: 'English (US)' },
    ];

    const res = selectSubtitleTracks(tracks, '简体中文', true);
    expect(res.strategy).toBe('llm-translate');
    if (res.strategy === 'llm-translate') {
      expect(res.sourceTrack.languageCode).toBe('en-US');
    }
  });

  it('detects videos already in target language', () => {
    const tracks: YouTubeCaptionTrack[] = [
      { baseUrl: 'https://yt/a-zh', languageCode: 'zh', kind: 'asr', vssId: 'a.zh' },
    ];
    const res = selectSubtitleTracks(tracks, '简体中文', true);
    expect(res.strategy).toBe('already-target');
  });
});

describe('Cue processor (JSON3 ASR merging, XML, WebVTT & alignment)', () => {
  it('merges fragmented YouTube JSON3 ASR word tokens into non-overlapping complete sentences', () => {
    const json3 = JSON.stringify({
      events: [
        {
          tStartMs: 1000,
          dDurationMs: 4000,
          segs: [
            { utf8: '[Music]' },
            { utf8: 'Welcome', tOffsetMs: 100 },
            { utf8: 'to', tOffsetMs: 400 },
            { utf8: 'TranslatePlug.', tOffsetMs: 700 },
          ],
        },
        {
          tStartMs: 2200,
          dDurationMs: 1000,
          aAppend: 1,
          segs: [{ utf8: '\n' }],
        },
        {
          tStartMs: 2600,
          dDurationMs: 3500,
          segs: [
            { utf8: 'It', tOffsetMs: 0 },
            { utf8: 'streams', tOffsetMs: 350 },
            { utf8: 'subtitles', tOffsetMs: 750 },
            { utf8: 'smoothly!', tOffsetMs: 1200 },
          ],
        },
      ],
    });

    const cues = parseTrackPayload(json3, true);
    expect(cues).toHaveLength(2);
    expect(cues[0]?.sourceText).toBe('Welcome to TranslatePlug.');
    expect(cues[1]?.sourceText).toBe('It streams subtitles smoothly!');
    expect(cues[0]!.endMs).toBeLessThanOrEqual(cues[1]!.startMs);

    expect(findActiveCue(cues, 1500)?.sourceText).toBe('Welcome to TranslatePlug.');
    expect(findActiveCue(cues, 3000)?.sourceText).toBe(
      'It streams subtitles smoothly!',
    );
  });

  it('holds each sentence seamlessly until the next sentence starts (5s -> 3s -> 6s with zero blank gap)', () => {
    // Simulates short acoustic speech events at 0s, 5s, 8s, 14s where raw speech lasted only ~0.8s
    const json3 = JSON.stringify({
      events: [
        {
          tStartMs: 0,
          dDurationMs: 850,
          segs: [
            { utf8: 'First' },
            { utf8: 'sentence', tOffsetMs: 250 },
            { utf8: 'spoken', tOffsetMs: 500 },
            { utf8: 'quickly.', tOffsetMs: 700 },
          ],
        },
        {
          tStartMs: 5000,
          dDurationMs: 700,
          segs: [
            { utf8: 'Second' },
            { utf8: 'short', tOffsetMs: 250 },
            { utf8: 'sentence.', tOffsetMs: 500 },
          ],
        },
        {
          tStartMs: 8000,
          dDurationMs: 900,
          segs: [
            { utf8: 'Third' },
            { utf8: 'sentence', tOffsetMs: 300 },
            { utf8: 'before', tOffsetMs: 550 },
            { utf8: 'next.', tOffsetMs: 750 },
          ],
        },
        {
          tStartMs: 14000,
          dDurationMs: 1200,
          segs: [
            { utf8: 'Fourth' },
            { utf8: 'sentence', tOffsetMs: 350 },
            { utf8: 'at', tOffsetMs: 600 },
            { utf8: 'fourteen.', tOffsetMs: 800 },
          ],
        },
      ],
    });

    const cues = parseTrackPayload(json3, true);
    expect(cues).toHaveLength(4);
    // Cue 0 must hold continuously [0 .. 5000] (full 5s!)
    expect(cues[0]?.startMs).toBe(0);
    expect(cues[0]?.endMs).toBe(5000);
    // Cue 1 must hold continuously [5000 .. 8000] (full 3s!)
    expect(cues[1]?.startMs).toBe(5000);
    expect(cues[1]?.endMs).toBe(8000);
    // Cue 2 must hold continuously [8000 .. 14000] (full 6s!)
    expect(cues[2]?.startMs).toBe(8000);
    expect(cues[2]?.endMs).toBe(14000);

    // Every single millisecond from 0ms..13999ms must have an active visible subtitle (zero blank gaps!)
    for (const t of [100, 1200, 2500, 4999, 5000, 6800, 7999, 8000, 11500, 13999]) {
      expect(findActiveCue(cues, t)).not.toBeNull();
    }
  });

  it('does not reset word timestamp to 0 or break mid-sentence when punctuation seg omits tOffsetMs', () => {
    const json3 = JSON.stringify({
      events: [
        {
          tStartMs: 0,
          dDurationMs: 5000,
          segs: [
            { utf8: 'When' },
            { utf8: 'we', tOffsetMs: 300 },
            { utf8: 'design', tOffsetMs: 650 },
            { utf8: 'systems', tOffsetMs: 950 },
            { utf8: ',' }, // Missing tOffsetMs! Previously reset startMs to 0 and triggered fake pause break!
            { utf8: 'clarity', tOffsetMs: 1250 },
            { utf8: 'matters', tOffsetMs: 1650 },
            { utf8: 'most.', tOffsetMs: 2100 },
          ],
        },
        {
          tStartMs: 5000,
          dDurationMs: 3000,
          segs: [{ utf8: 'Next sentence starts at five seconds.' }],
        },
      ],
    });

    const cues = parseTrackPayload(json3, true);
    expect(cues).toHaveLength(2);
    expect(cues[0]?.sourceText).toBe('When we design systems, clarity matters most.');
    expect(cues[0]?.startMs).toBe(0);
    expect(cues[0]?.endMs).toBe(5000);
  });

  it('parses srv3 XML and WebVTT payloads and aligns official bilingual tracks', () => {
    const srv3 = `
      <timedtext><body>
        <p t="1000" d="2000">First English line.</p>
        <p t="3200" d="2000">Second English line.</p>
      </body></timedtext>
    `;
    const vtt = `WEBVTT

00:01.000 --> 00:03.000
第一句官方中字

00:03.200 --> 00:05.200
第二句官方中字`;

    const enCues = parseTrackPayload(srv3, false);
    const zhCues = parseTrackPayload(vtt, false);
    expect(enCues).toHaveLength(2);
    expect(zhCues).toHaveLength(2);

    const aligned = alignOfficialBilingualCues(zhCues, enCues);
    expect(aligned[0]?.translatedText).toBe('第一句官方中字');
    expect(aligned[0]?.sourceText).toBe('First English line.');
    expect(aligned[0]?.isOfficialTarget).toBe(true);
  });
});

describe('Sliding-window subtitle pre-translator & YouTube Player UI', () => {
  it('dispatches urgent 3-cue batch first, caps lookahead window, and resets cleanly on seek', () => {
    // 30 cues spaced every 10 seconds (0s .. 290s -> ~5 minutes total)
    const cues: SubtitleCue[] = Array.from({ length: 30 }, (_, i) => ({
      id: `cue-${i}`,
      index: i,
      startMs: i * 10_000,
      endMs: i * 10_000 + 8000,
      sourceText: `Sentence number ${i + 1} in the video.`,
    }));

    const events: string[] = [];
    const batches: Array<{ ids: string[]; gen: number }> = [];

    const sliding = new SlidingSubtitleTranslator({
      cues,
      videoTitle: 'Deep Dive into Browser Extensions',
      lookaheadMs: 95_000, // 95s window -> covers cues 0..9 (0s..90s), NOT cues 10..29!
      onResetInFlight: () => {
        events.push('reset');
      },
      onDispatchBatch: (job, gen) => {
        events.push(`batch:${job.cues.length}`);
        batches.push({ ids: job.cues.map((c) => c.id), gen });
      },
    });

    sliding.tick(0, true);
    // First batch must be urgent 3 cues (0,1,2), second batch remaining 7 cues (3..9) inside 95s window
    expect(batches).toHaveLength(2);
    expect(batches[0]?.ids).toEqual(['cue-0', 'cue-1', 'cue-2']);
    expect(batches[1]?.ids).toHaveLength(7);
    // Cues beyond 95s (cue-10 .. cue-29) must NOT be translated yet
    expect(batches.flatMap((b) => b.ids)).not.toContain('cue-10');

    // Seek far ahead to 200s -> must call onResetInFlight BEFORE dispatching new urgent batch at 200s!
    events.length = 0;
    batches.length = 0;
    const resetTriggered = sliding.onSeek(200_000);
    expect(resetTriggered).toBe(true);
    expect(events[0]).toBe('reset');
    expect(events[1]).toBe('batch:3');
    expect(batches[0]?.ids).toEqual(['cue-20', 'cue-21', 'cue-22']);
  });

  it('mounts control button inside #movie_player and switches bilingual vs translatedOnly subtitle display', () => {
    document.body.innerHTML = `
      <div id="movie_player">
        <video></video>
        <div class="ytp-caption-window-container">Native captions</div>
        <div class="ytp-chrome-bottom">
          <div class="ytp-right-controls">
            <button class="ytp-subtitles-button ytp-button">CC</button>
          </div>
        </div>
      </div>
    `;

    let toggled = 0;
    let modeToggled = 0;
    const ui = new YouTubePlayerUI(document, {
      onToggle: () => toggled++,
      onToggleMode: () => modeToggled++,
      onBottomPercentChange: () => {},
    });

    expect(ui.ensureMounted()).toBe(true);
    const btn = document.querySelector<HTMLButtonElement>('.tp-yt-ctrl-btn');
    expect(btn).not.toBeNull();

    btn!.click();
    expect(toggled).toBe(1);

    btn!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    expect(modeToggled).toBe(1);

    ui.setState(true, false);
    expect(document.getElementById('movie_player')?.classList.contains('tp-yt-subs-active')).toBe(
      true,
    );

    const sampleCue: SubtitleCue = {
      id: 'c1',
      index: 0,
      startMs: 0,
      endMs: 3000,
      sourceText: 'Hello world',
      translatedText: '你好世界',
    };

    ui.renderCue(sampleCue, 'bilingual');
    expect(document.querySelector<HTMLElement>('.tp-yt-sub-orig')?.hidden).toBe(false);

    ui.renderCue(sampleCue, 'translatedOnly');
    expect(document.querySelector<HTMLElement>('.tp-yt-sub-orig')?.hidden).toBe(true);

    ui.destroy();
    expect(document.documentElement.hasAttribute('data-tp-yt-sub-active')).toBe(false);
  });
});
