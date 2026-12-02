import type { ModelProfile } from './types';

export interface BatchTranslateItem {
  id: string;
  text: string;
}

export interface StreamTranslateOptions {
  profile: ModelProfile;
  targetLang: string;
  items: BatchTranslateItem[];
  pageTitle?: string;
  contextHint?: string;
  signal?: AbortSignal;
  onItemDelta: (itemId: string, text: string) => void;
  onItemComplete: (itemId: string, text: string) => void;
}

/**
 * 规范化 OpenAI 兼容接口的 Chat Completions URL：
 * - https://api.deepseek.com            -> https://api.deepseek.com/v1/chat/completions
 * - https://api.deepseek.com/v1         -> https://api.deepseek.com/v1/chat/completions
 * - https://openrouter.ai/api/v1        -> https://openrouter.ai/api/v1/chat/completions
 * - https://.../v1beta/openai           -> https://.../v1beta/openai/chat/completions
 * - https://.../v1/chat/completions     -> 原样保留
 */
export function normalizeChatCompletionsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('请先在设置页配置模型接口 Base URL');
  }
  if (/\/chat\/completions$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (!cleanPath || cleanPath === '/') {
      return `${trimmed}/v1/chat/completions`;
    }
    return `${trimmed}/chat/completions`;
  } catch {
    return `${trimmed}/chat/completions`;
  }
}

/**
 * 根据 OpenAI 兼容 Base URL 推导 GET /models 列表接口地址。
 */
export function normalizeModelsUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('请先填写 Base URL');
  }
  if (/\/chat\/completions$/i.test(trimmed)) {
    return trimmed.replace(/\/chat\/completions$/i, '/models');
  }
  if (/\/models$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (!cleanPath || cleanPath === '/') {
      return `${trimmed}/v1/models`;
    }
    return `${trimmed}/models`;
  } catch {
    return `${trimmed}/models`;
  }
}

const NON_CHAT_MODEL_REGEX =
  /(text-embedding|embedding|whisper|tts-|dall-e|omni-moderation|moderation|rerank|babbage-002|davinci-002|imagen-|veo-|-s2tt|-s2st|speech-to-)/i;

const NON_CHAT_MODEL_TYPES = new Set([
  'audio',
  'embedding',
  'embeddings',
  'image',
  'tts',
  'asr',
  'rerank',
  'moderation',
]);

interface OpenAIModelEntry {
  id?: string;
  name?: string;
  type?: string;
  model_type?: string;
  capabilities?: {
    chat?: boolean;
  };
}

interface OpenAIModelsResponse {
  data?: OpenAIModelEntry[];
  models?: OpenAIModelEntry[];
}

function isNonChatModelEntry(entry: OpenAIModelEntry): boolean {
  if (entry.capabilities?.chat === false) return true;
  if (
    typeof entry.type === 'string' &&
    NON_CHAT_MODEL_TYPES.has(entry.type.trim().toLowerCase())
  ) {
    return true;
  }
  if (
    typeof entry.model_type === 'string' &&
    NON_CHAT_MODEL_TYPES.has(entry.model_type.trim().toLowerCase())
  ) {
    return true;
  }
  return false;
}

/**
 * 拉取服务商支持的模型 ID 列表（兼容 OpenAI /v1/models、Gemini OpenAI 端点及本地 Ollama）。
 */
export async function fetchAvailableModels(
  baseUrl: string,
  apiKey: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const endpoint = normalizeModelsUrl(baseUrl);
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (apiKey.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }

  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'GET',
      headers,
      credentials: 'omit',
      signal,
    });
  } catch (err) {
    throw new Error(
      err instanceof Error ? err.message : '网络请求失败，请检查 Base URL',
    );
  }

  if (!res.ok) {
    // Fallback for older local Ollama instances exposing /api/tags
    if (/localhost:11434|127\.0\.0\.1:11434/i.test(baseUrl)) {
      const ollamaTags = await tryFetchOllamaTags(baseUrl, signal);
      if (ollamaTags.length > 0) return ollamaTags;
    }
    const body = await safeReadText(res);
    throw new Error(formatHttpError(res.status, body));
  }

  const json = (await res.json()) as OpenAIModelsResponse;
  const rawList: string[] = [];

  const entries = Array.isArray(json.data)
    ? json.data
    : Array.isArray(json.models)
      ? json.models
      : [];

  for (const item of entries) {
    if (!item || isNonChatModelEntry(item)) continue;
    const id = item.id ?? item.name;
    if (typeof id === 'string' && id.trim()) {
      rawList.push(id.trim());
    }
  }

  const isGoogleEndpoint = /generativelanguage\.googleapis\.com/i.test(baseUrl);
  const normalized = Array.from(
    new Set(
      rawList.map((id) =>
        isGoogleEndpoint ? id.replace(/^models\//i, '') : id,
      ),
    ),
  );

  const chatOnly = normalized.filter((id) => !NON_CHAT_MODEL_REGEX.test(id));
  const finalModels = chatOnly.length > 0 ? chatOnly : normalized;

  return finalModels.sort((a, b) => a.localeCompare(b));
}

async function tryFetchOllamaTags(
  baseUrl: string,
  signal?: AbortSignal,
): Promise<string[]> {
  try {
    const origin = new URL(baseUrl.trim()).origin;
    const res = await fetch(`${origin}/api/tags`, {
      method: 'GET',
      credentials: 'omit',
      signal,
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { models?: Array<{ name?: string }> };
    return (json.models ?? [])
      .map((m) => m.name?.trim() ?? '')
      .filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * 过滤推理模型（如 DeepSeek-R1 / Qwen3）在 content 中输出的 <think>...</think> 思考块。
 */
export class ThinkTagStripper {
  private inThink = false;
  private pending = '';

  feed(chunk: string): string {
    if (!chunk) return '';
    this.pending += chunk;
    let output = '';

    while (this.pending.length > 0) {
      if (!this.inThink) {
        const lower = this.pending.toLowerCase();
        const openIdx = lower.indexOf('<think>');
        if (openIdx !== -1) {
          output += this.pending.slice(0, openIdx);
          this.pending = this.pending.slice(openIdx + '<think>'.length);
          this.inThink = true;
          continue;
        }
        // Hold back trailing prefix of "<think>" in case tag splits across chunks
        const holdLen = partialSuffixMatch(lower, '<think>');
        if (holdLen > 0) {
          output += this.pending.slice(0, this.pending.length - holdLen);
          this.pending = this.pending.slice(this.pending.length - holdLen);
        } else {
          output += this.pending;
          this.pending = '';
        }
        break;
      } else {
        const lower = this.pending.toLowerCase();
        const closeIdx = lower.indexOf('</think>');
        if (closeIdx !== -1) {
          this.pending = this.pending.slice(closeIdx + '</think>'.length);
          this.inThink = false;
          continue;
        }
        const holdLen = partialSuffixMatch(lower, '</think>');
        this.pending =
          holdLen > 0 ? this.pending.slice(this.pending.length - holdLen) : '';
        break;
      }
    }

    return output;
  }

  flush(): string {
    if (this.inThink || !this.pending) {
      this.pending = '';
      return '';
    }
    const out = this.pending;
    this.pending = '';
    return out;
  }
}

function partialSuffixMatch(haystack: string, needle: string): number {
  const maxLen = Math.min(haystack.length, needle.length - 1);
  for (let len = maxLen; len >= 1; len--) {
    if (haystack.endsWith(needle.slice(0, len))) {
      return len;
    }
  }
  return 0;
}

const MARKER_REGEX = /(?:^|\r?\n)[ \t]*\[\[(\d+)\]\][ \t]*(?:\r?\n)?/g;
const PARTIAL_MARKER_TAIL_REGEX = /(?:^|\r?\n)[ \t]*\[(?:\[(?:\d*(?:\])?)?)?$/;

/**
 * 增量解析 [[1]] / [[2]] 分隔的批量流式输出。
 * 确保标记跨 chunk 拆分时不会闪烁到界面，并逐段实时派发 delta 与 complete 事件。
 */
export class IndexedBatchStreamParser {
  private readonly thinkStripper = new ThinkTagStripper();
  private buffer = '';
  private currentIndex: number | null = null;
  private readonly buffers = new Map<number, string>();
  private readonly completed = new Set<number>();

  constructor(
    private readonly onDelta: (index: number, text: string) => void,
    private readonly onComplete: (index: number, text: string) => void,
  ) {}

  feed(rawChunk: string): void {
    const cleaned = this.thinkStripper.feed(rawChunk);
    if (!cleaned) return;
    this.buffer += cleaned;
    this.drain(false);
  }

  finish(): Map<number, string> {
    const tail = this.thinkStripper.flush();
    if (tail) {
      this.buffer += tail;
    }
    this.drain(true);

    if (this.currentIndex !== null && !this.completed.has(this.currentIndex)) {
      this.finalizeIndex(this.currentIndex);
    }

    const result = new Map<number, string>();
    for (const [idx, text] of this.buffers.entries()) {
      const trimmed = text.trim();
      if (trimmed) {
        result.set(idx, trimmed);
      }
    }
    return result;
  }

  private drain(isFinal: boolean): void {
    let safeText = this.buffer;
    let holdBack = '';

    if (!isFinal) {
      const partialMatch = PARTIAL_MARKER_TAIL_REGEX.exec(this.buffer);
      if (partialMatch) {
        safeText = this.buffer.slice(0, partialMatch.index);
        holdBack = this.buffer.slice(partialMatch.index);
      }
    }

    this.buffer = holdBack;
    if (!safeText) return;

    MARKER_REGEX.lastIndex = 0;
    let lastPos = 0;
    let match: RegExpExecArray | null;

    while ((match = MARKER_REGEX.exec(safeText)) !== null) {
      const before = safeText.slice(lastPos, match.index);
      if (before && this.currentIndex !== null) {
        this.appendToIndex(this.currentIndex, before);
      }

      const nextIndex = Number(match[1]);
      if (
        this.currentIndex !== null &&
        this.currentIndex !== nextIndex &&
        !this.completed.has(this.currentIndex)
      ) {
        this.finalizeIndex(this.currentIndex);
      }

      this.currentIndex = nextIndex;
      if (!this.buffers.has(nextIndex)) {
        this.buffers.set(nextIndex, '');
      }
      lastPos = match.index + match[0].length;
    }

    const remainder = safeText.slice(lastPos);
    if (remainder && this.currentIndex !== null) {
      this.appendToIndex(this.currentIndex, remainder);
    }
  }

  private appendToIndex(index: number, chunk: string): void {
    const prev = this.buffers.get(index) ?? '';
    const next = prev + chunk;
    this.buffers.set(index, next);
    const trimmed = next.trim();
    if (trimmed) {
      this.onDelta(index, trimmed);
    }
  }

  private finalizeIndex(index: number): void {
    this.completed.add(index);
    const text = (this.buffers.get(index) ?? '').trim();
    if (text) {
      this.onComplete(index, text);
    }
  }
}

export function buildSystemPrompt(
  targetLang: string,
  isBatch: boolean,
  customPrompt?: string,
  pageTitle?: string,
  contextHint?: string,
): string {
  const parts: string[] = [];

  if (customPrompt && customPrompt.trim()) {
    parts.push(customPrompt.trim());
  } else {
    parts.push(
      `你是一位专业、克制的网页双语阅读翻译助手。请将用户输入精准、自然、地道地翻译为${targetLang}。`,
      '原则：保留反引号 `...` 包裹的行内代码、命令、变量名、文件路径、URL 以及常见专有名词/品牌名不强行意译；不要添加解释、注释或额外寒暄。',
    );
  }

  parts.push(
    '排版结构要求：严格保持原文的换行与空行结构。原文有换行（\\n）或空行分段（\\n\\n）的地方，译文必须在对应位置同步换行或保留空行，绝不要将多行合并成一段。',
  );

  if (isBatch) {
    parts.push(
      '输入由多段带编号标记的文本组成（格式为 [[1]]、[[2]] 等）。请严格按照原编号顺序逐段输出，每段译文前必须保留对应的 [[编号]] 标记并独占一行，不要合并段落、不要漏翻、不要用 Markdown 代码块包裹整个输出。',
    );
  } else {
    parts.push('请直接输出译文正文，不要包含引号、前缀说明或代码块包裹。');
  }

  if (pageTitle && pageTitle.trim()) {
    parts.push(`当前网页标题：${pageTitle.trim().slice(0, 140)}`);
  }
  if (contextHint && contextHint.trim()) {
    parts.push(`站点语境提示：${contextHint.trim().slice(0, 300)}`);
  }

  return parts.join('\n');
}

export function buildBatchUserPrompt(items: BatchTranslateItem[]): string {
  const first = items[0];
  if (items.length === 1 && first) {
    return first.text;
  }
  return items.map((item, idx) => `[[${idx + 1}]]\n${item.text}`).join('\n\n');
}

/**
 * 调用 OpenAI 兼容接口进行流式翻译（支持单段直出与批量 [[N]] 流式解析）。
 * 返回本次成功完成翻译的 itemId -> 译文 映射。
 */
export async function streamTranslateBatch(
  options: StreamTranslateOptions,
): Promise<Map<string, string>> {
  const {
    profile,
    targetLang,
    items,
    pageTitle,
    contextHint,
    signal,
    onItemDelta,
    onItemComplete,
  } = options;

  if (items.length === 0) {
    return new Map();
  }

  const endpoint = normalizeChatCompletionsUrl(profile.baseUrl);
  const isBatch = items.length > 1;
  const systemPrompt = buildSystemPrompt(
    targetLang,
    isBatch,
    profile.systemPrompt,
    pageTitle,
    contextHint,
  );
  const userPrompt = buildBatchUserPrompt(items);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (profile.apiKey.trim()) {
    headers.Authorization = `Bearer ${profile.apiKey.trim()}`;
  }

  const response = await fetchWithRetry(
    endpoint,
    {
      method: 'POST',
      headers,
      credentials: 'omit',
      signal,
      body: JSON.stringify({
        model: profile.model.trim(),
        temperature: profile.temperature,
        stream: true,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    },
    signal,
  );

  if (!response.ok) {
    const errorText = await safeReadText(response);
    throw new Error(formatHttpError(response.status, errorText));
  }

  const contentType = response.headers.get('content-type') ?? '';
  // Fallback if a proxy ignores stream:true and returns plain JSON
  if (contentType.includes('application/json')) {
    const json = (await response.json()) as OpenAIChatCompletionResponse;
    const fullContent = json.choices?.[0]?.message?.content ?? '';
    return parseWholeResponse(items, fullContent, onItemDelta, onItemComplete);
  }

  if (!response.body) {
    throw new Error('模型接口未返回可读响应流');
  }

  const completedMap = new Map<string, string>();
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let sseBuffer = '';

  if (!isBatch) {
    const targetItem = items[0];
    if (!targetItem) return completedMap;
    const stripper = new ThinkTagStripper();
    let acc = '';

    await readSseLines(reader, decoder, (data) => {
      const delta = extractDeltaContent(data);
      if (!delta) return;
      const cleaned = stripper.feed(delta);
      if (cleaned) {
        acc += cleaned;
        const trimmed = acc.trim();
        if (trimmed) onItemDelta(targetItem.id, trimmed);
      }
    }, () => sseBuffer, (v) => { sseBuffer = v; });

    acc += stripper.flush();
    const finalText = acc.trim();
    if (finalText) {
      completedMap.set(targetItem.id, finalText);
      onItemComplete(targetItem.id, finalText);
    }
    return completedMap;
  }

  // Batch mode with [[1]]..[[N]] parser
  const parser = new IndexedBatchStreamParser(
    (index, text) => {
      const item = items[index - 1];
      if (item) onItemDelta(item.id, text);
    },
    (index, text) => {
      const item = items[index - 1];
      if (item) {
        completedMap.set(item.id, text);
        onItemComplete(item.id, text);
      }
    },
  );

  await readSseLines(reader, decoder, (data) => {
    const delta = extractDeltaContent(data);
    if (delta) {
      parser.feed(delta);
    }
  }, () => sseBuffer, (v) => { sseBuffer = v; });

  const parsed = parser.finish();
  for (const [index, text] of parsed.entries()) {
    const item = items[index - 1];
    if (item && !completedMap.has(item.id)) {
      completedMap.set(item.id, text);
      onItemComplete(item.id, text);
    }
  }

  return completedMap;
}

function parseWholeResponse(
  items: BatchTranslateItem[],
  content: string,
  onItemDelta: (itemId: string, text: string) => void,
  onItemComplete: (itemId: string, text: string) => void,
): Map<string, string> {
  const completedMap = new Map<string, string>();
  const single = items[0];
  if (items.length === 1 && single) {
    const stripper = new ThinkTagStripper();
    const text = (stripper.feed(content) + stripper.flush()).trim();
    if (text) {
      completedMap.set(single.id, text);
      onItemDelta(single.id, text);
      onItemComplete(single.id, text);
    }
    return completedMap;
  }

  const parser = new IndexedBatchStreamParser(
    (index, text) => {
      const item = items[index - 1];
      if (item) onItemDelta(item.id, text);
    },
    (index, text) => {
      const item = items[index - 1];
      if (item) {
        completedMap.set(item.id, text);
        onItemComplete(item.id, text);
      }
    },
  );
  parser.feed(content);
  const parsed = parser.finish();
  for (const [index, text] of parsed.entries()) {
    const item = items[index - 1];
    if (item && !completedMap.has(item.id)) {
      completedMap.set(item.id, text);
      onItemComplete(item.id, text);
    }
  }
  return completedMap;
}

async function readSseLines(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  decoder: TextDecoder,
  onData: (payload: string) => void,
  getBuf: () => string,
  setBuf: (v: string) => void,
): Promise<void> {
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      setBuf(getBuf() + decoder.decode(value, { stream: true }));

      let buf = getBuf();
      let newlineIdx = buf.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = buf.slice(0, newlineIdx).trim();
        buf = buf.slice(newlineIdx + 1);
        if (line.startsWith('data:')) {
          const payload = line.slice(5).trim();
          if (payload && payload !== '[DONE]') {
            onData(payload);
          }
        }
        newlineIdx = buf.indexOf('\n');
      }
      setBuf(buf);
    }

    const tail = (getBuf() + decoder.decode()).trim();
    if (tail.startsWith('data:')) {
      const payload = tail.slice(5).trim();
      if (payload && payload !== '[DONE]') {
        onData(payload);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

interface OpenAIChatCompletionResponse {
  choices?: Array<{
    delta?: { content?: string | null };
    message?: { content?: string | null };
  }>;
}

function extractDeltaContent(payload: string): string {
  try {
    const parsed = JSON.parse(payload) as OpenAIChatCompletionResponse;
    const choice = parsed.choices?.[0];
    if (!choice) return '';
    return choice.delta?.content ?? choice.message?.content ?? '';
  } catch {
    return '';
  }
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  signal?: AbortSignal,
  maxRetries = 2,
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, init);
      if (res.status !== 429 && res.status < 500) {
        return res;
      }
      if (attempt === maxRetries) {
        return res;
      }
      const retryAfter = Number(res.headers.get('retry-after'));
      const delayMs =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 6000)
          : 700 * (attempt + 1);
      await abortableDelay(delayMs, signal);
    } catch (err) {
      if (signal?.aborted) throw err;
      lastError = err;
      if (attempt === maxRetries) break;
      await abortableDelay(600 * (attempt + 1), signal);
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('网络请求失败，请检查 Base URL 或本地代理设置');
}

function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function safeReadText(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, 320);
  } catch {
    return '';
  }
}

function formatHttpError(status: number, body: string): string {
  let detail = '';
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } };
    detail = parsed.error?.message ?? '';
  } catch {
    const trimmed = body.trim();
    detail = /^<!doctype html|<html/i.test(trimmed)
      ? trimmed.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
      : trimmed;
  }

  if (status === 401) {
    return `API Key 无效或未授权 (401)${detail ? `: ${detail}` : ''}`;
  }
  if (status === 404) {
    return `接口路径或模型名称不存在 (404)${detail ? `: ${detail}` : ''}`;
  }
  if (status === 429) {
    return `触发模型接口速率限制 (429)，可适当调低并发数${detail ? `: ${detail}` : ''}`;
  }
  return `模型接口请求失败 (${status})${detail ? `: ${detail}` : ''}`;
}
