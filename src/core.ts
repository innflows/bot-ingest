/**
 * @innflows/bot-ingest — Server & Edge AI Crawler Forwarder Core
 */
import { AnalyticsRegion, BotIngestOptions, IngestLogEntry, ResolvedOptions } from './types';

export const ENDPOINTS: Record<AnalyticsRegion, string> = {
  global: 'https://analytics.innflows.com/api/analytics/track-server',
  cn: 'https://analytics.innflows.cn/api/analytics/track-server',
};

const DEFAULTS = {
  region: 'global' as AnalyticsRegion,
  flushAt: 50,
  flushIntervalMs: 10000,
  maxBufferSize: 1000,
  timeoutMs: 5000,
  prefilter: true,
  ignoreStaticAssets: false,
  debug: false,
};

/**
 * Generous edge bot prefilter hints (authoritative classification runs on Innflows Analytics server).
 */
export const BOT_HINTS: readonly string[] = [
  'bot',
  'crawler',
  'spider',
  'gptbot',
  'oai-searchbot',
  'chatgpt-user',
  'openai',
  'claudebot',
  'claude-web',
  'anthropic',
  'perplexity',
  'gemini',
  'google-extended',
  'googleother',
  'applebot',
  'bytespider',
  'meta-external',
  'facebookexternalhit',
  'amazonbot',
  'cohere-ai',
  'ccbot',
  'diffbot',
  'deepseek',
  'mistralai',
  'duckassist',
  'youbot',
  'phindbot',
  'petalbot',
  'timpibot',
  'qwen',
  'hunyuan',
  'doubao',
  'sogou',
  'baiduspider',
  'bingpreview',
];

const STATIC_EXT_RE = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|css|js|mjs|cjs|map|woff2?|ttf|eot|mp4|webm|mp3|zip|gz)$/i;

export function resolveOptions(options: BotIngestOptions = {}): ResolvedOptions {
  const env = typeof process !== 'undefined' && process.env ? process.env : ({} as Record<string, string | undefined>);
  const rawRegion = (options.region || env.GEO_BOT_INGEST_REGION || DEFAULTS.region).toLowerCase();
  const region: AnalyticsRegion = rawRegion === 'cn' ? 'cn' : 'global';

  return {
    region,
    endpoint: options.endpoint || env.GEO_BOT_INGEST_URL || ENDPOINTS[region],
    ingestKey: options.ingestKey || env.GEO_BOT_INGEST_KEY || '',
    appId: options.appId || env.GEO_BOT_INGEST_APP_ID || '',
    flushAt: options.flushAt ?? DEFAULTS.flushAt,
    flushIntervalMs: options.flushIntervalMs ?? DEFAULTS.flushIntervalMs,
    maxBufferSize: options.maxBufferSize ?? DEFAULTS.maxBufferSize,
    timeoutMs: options.timeoutMs ?? DEFAULTS.timeoutMs,
    prefilter: options.prefilter ?? DEFAULTS.prefilter,
    ignoreStaticAssets: options.ignoreStaticAssets ?? DEFAULTS.ignoreStaticAssets,
    ignorePaths: options.ignorePaths ? [...options.ignorePaths] : [],
    debug: options.debug ?? DEFAULTS.debug,
  };
}

/**
 * Lightweight edge prefilter to check if a User-Agent resembles a crawler/bot/AI fetcher.
 */
export function looksLikeBot(userAgent?: string | null): boolean {
  if (!userAgent) return false;
  const ua = userAgent.toLowerCase();
  return BOT_HINTS.some((h) => ua.includes(h));
}

/**
 * Check whether a request path should be skipped based on static-asset or prefix rules.
 * Machine-readable GEO discovery endpoints (`/llms.txt`, `/robots.txt`, `/sitemap.xml`) are never skipped.
 */
export function shouldIgnorePath(pathname: string | undefined, opts: Pick<ResolvedOptions, 'ignoreStaticAssets' | 'ignorePaths'>): boolean {
  if (!pathname) return false;
  if (opts.ignorePaths.length > 0 && opts.ignorePaths.some((p) => pathname.startsWith(p))) {
    return true;
  }
  if (!opts.ignoreStaticAssets) return false;
  const lower = pathname.toLowerCase();
  if (lower.endsWith('/llms.txt') || lower.endsWith('/llms-full.txt') || lower.endsWith('/robots.txt') || lower.endsWith('.xml')) {
    return false;
  }
  return STATIC_EXT_RE.test(lower);
}

/**
 * Sanitize optional idempotent request ID (`rid`) to <= 64 chars as required by server index.
 */
export function normalizeRequestId(rid?: string | null): string | undefined {
  if (!rid) return undefined;
  const trimmed = String(rid).trim();
  if (!trimmed) return undefined;
  return trimmed.length > 64 ? trimmed.slice(0, 64) : trimmed;
}

/**
 * Non-blocking batched forwarder for server & edge AI crawler access logs.
 */
export class BotIngestForwarder {
  private buffer: IngestLogEntry[] = [];
  private lastFlushAt: number = Date.now();
  private timer: ReturnType<typeof setTimeout> | null = null;
  public readonly opts: ResolvedOptions;

  constructor(options: BotIngestOptions = {}) {
    this.opts = resolveOptions(options);
    this.log('initialized', {
      endpoint: this.opts.endpoint,
      region: this.opts.region,
      hasKey: Boolean(this.opts.ingestKey),
      appId: this.opts.appId,
    });
  }

  public isEnabled(): boolean {
    return Boolean(this.opts.endpoint) && (Boolean(this.opts.ingestKey) || Boolean(this.opts.appId));
  }

  public track(entry: IngestLogEntry): Promise<void> | null {
    try {
      if (!this.isEnabled()) return null;
      if (shouldIgnorePath(entry.path, this.opts)) return null;
      if (this.opts.prefilter && !looksLikeBot(entry.userAgent)) return null;

      const normalized: IngestLogEntry = {
        ...entry,
        rid: normalizeRequestId(entry.rid),
      };
      if (!normalized.rid) delete normalized.rid;

      this.buffer.push(normalized);
      if (this.buffer.length > this.opts.maxBufferSize) {
        this.buffer.splice(0, this.buffer.length - this.opts.maxBufferSize);
      }

      const now = Date.now();
      if (this.buffer.length >= this.opts.flushAt || now - this.lastFlushAt >= this.opts.flushIntervalMs) {
        return this.flush();
      }
      this.scheduleFlush();
      return null;
    } catch (err) {
      this.log('track error', err);
      return null;
    }
  }

  public async flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.buffer.length === 0) return;
    const batch = this.buffer;
    this.buffer = [];
    this.lastFlushAt = Date.now();
    await this.send(batch);
  }

  private scheduleFlush(): void {
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.opts.flushIntervalMs);
    if (this.timer && typeof (this.timer as { unref?: () => void }).unref === 'function') {
      (this.timer as { unref: () => void }).unref();
    }
  }

  private async send(entries: IngestLogEntry[]): Promise<void> {
    const { endpoint, ingestKey, appId, timeoutMs } = this.opts;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (ingestKey) {
      headers['Authorization'] = `Bearer ${ingestKey}`;
    }
    const logs = appId ? entries.map((e) => ({ ...e, appId })) : entries;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({ logs }),
        signal: controller.signal,
      });
      this.log('sent', { count: entries.length });
    } catch (err) {
      this.log('send failed', err);
    } finally {
      clearTimeout(timer);
    }
  }

  private log(...args: unknown[]): void {
    if (this.opts.debug && typeof console !== 'undefined') {
      console.log('[bot-ingest]', ...args);
    }
  }
}
