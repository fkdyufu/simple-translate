export interface YouTubeCaptionTrack {
  baseUrl: string;
  languageCode: string;
  vssId?: string;
  /** 'asr' 表示 YouTube 自动语音识别字幕；未定义或空通常表示创作者上传的人工字幕 */
  kind?: string;
  isTranslatable?: boolean;
  name?: string;
}

export interface YouTubeVideoMeta {
  videoId: string;
  title: string;
  author?: string;
  tracks: YouTubeCaptionTrack[];
}

export interface SubtitleCue {
  id: string;
  index: number;
  startMs: number;
  endMs: number;
  sourceText: string;
  translatedText?: string;
  /** 是否直接来自创作者上传的官方目标语言字幕（无需消耗大模型 Token） */
  isOfficialTarget?: boolean;
}

export type MainBridgeRequest =
  | {
      channel: 'tp-yt-bridge-req';
      requestId: string;
      action: 'GET_VIDEO_META';
      videoId: string;
    }
  | {
      channel: 'tp-yt-bridge-req';
      requestId: string;
      action: 'FETCH_TRACK_DATA';
      videoId: string;
      baseUrl: string;
      languageCode: string;
    };

export type MainBridgeResponse =
  | {
      channel: 'tp-yt-bridge-res';
      requestId: string;
      ok: true;
      meta?: YouTubeVideoMeta;
      rawTrack?: string;
    }
  | {
      channel: 'tp-yt-bridge-res';
      requestId: string;
      ok: false;
      error: string;
    };
