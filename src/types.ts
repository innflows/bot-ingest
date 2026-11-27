/**
 * @innflows/bot-ingest — Unified Types for Server/Edge AI Crawler Ingestion & Browser AI-Referral Analytics
 */

export type AnalyticsRegion = 'global' | 'cn';

/**
 * Single server/edge HTTP access log entry forwarded to Innflows Analytics (`/api/analytics/track-server`).
 */
export interface IngestLogEntry {
  /** Idempotent request ID (e.g. nginx `$request_id`, `cf-ray`, `x-request-id`, max 64 chars) */
  rid?: string;
  /** HTTP method (`GET`, `HEAD`, etc.) */
  method?: string;
  /** Hostname without port */
  host?: string;
  /** Request pathname (e.g. `/pricing`, `/llms.txt`) */
  path?: string;
  /** Optional full URL */
  url?: string;
  /** HTTP response status code */
  statusCode?: number;
  /** Client IP address */
  ip?: string;
  /** Raw User-Agent string (authoritative bot classification runs server-side) */
  userAgent?: string;
  /** HTTP Referer header */
  referer?: string;
  /** Raw query string including leading `?`, e.g. `?utm_source=chatgpt.com` */
  queryString?: string;
  /** ISO-8601 timestamp */
  timestamp?: string;
}

/**
 * Server & Edge AI crawler ingestion configuration.
 */
export interface BotIngestOptions {
  /**
   * Custom server ingest endpoint. Defaults to `GEO_BOT_INGEST_URL` or regional Innflows endpoint.
   */
  endpoint?: string;
  /**
   * Regional endpoint preset: `'global'` (`https://analytics.innflows.com`) or `'cn'` (`https://analytics.innflows.cn`).
   * Can also be set via `GEO_BOT_INGEST_REGION`.
   */
  region?: AnalyticsRegion;
  /**
   * Tenant ingest key (`Authorization: Bearer <key>`). Defaults to `GEO_BOT_INGEST_KEY`.
   */
  ingestKey?: string;
  /**
   * Optional application ID (`GEO_BOT_INGEST_APP_ID`).
   */
  appId?: string;
  /** Flush immediately once buffer reaches this count (default: `50`) */
  flushAt?: number;
  /** Max interval in ms between flushes (default: `10000`) */
  flushIntervalMs?: number;
  /** Max buffered entries before dropping oldest (default: `1000`) */
  maxBufferSize?: number;
  /** Per-flush HTTP timeout in ms (default: `5000`) */
  timeoutMs?: number;
  /** Enable lightweight User-Agent bot prefiltering at the edge (default: `true`) */
  prefilter?: boolean;
  /** Skip noisy static binary/asset extensions like `.png`, `.css`, `.woff2` while keeping `/llms.txt` & `/robots.txt` (default: `false` for backward compatibility) */
  ignoreStaticAssets?: boolean;
  /** Additional path prefixes to ignore (e.g. `['/_next/static', '/healthz']`) */
  ignorePaths?: string[];
  /** Print debug logs to console (default: `false`) */
  debug?: boolean;
}

export interface ResolvedOptions {
  endpoint: string;
  region: AnalyticsRegion;
  ingestKey: string;
  appId: string;
  flushAt: number;
  flushIntervalMs: number;
  maxBufferSize: number;
  timeoutMs: number;
  prefilter: boolean;
  ignoreStaticAssets: boolean;
  ignorePaths: string[];
  debug: boolean;
}

/**
 * Detected AI search / assistant referral attribution in the browser.
 */
export interface AiReferralAttribution {
  /** Whether the visit originated from a recognized AI search engine or assistant */
  isAiReferral: boolean;
  /** Canonical AI platform slug (e.g. `'chatgpt'`, `'perplexity'`, `'claude'`, `'gemini'`, `'copilot'`, `'grok'`, `'deepseek'`, `'doubao'`, `'kimi'`, `'qwen'`) */
  platform: string | null;
  /** Detection signal (`'referrer'`, `'utm'`, or `null`) */
  matchedBy: 'referrer' | 'utm' | null;
  /** Raw `document.referrer` */
  referrer: string;
  /** Parsed `utm_source` if present */
  utmSource: string | null;
  /** Parsed `utm_medium` if present */
  utmMedium: string | null;
  /** Parsed `utm_campaign` if present */
  utmCampaign: string | null;
}

/**
 * Frontend Browser SDK configuration (`/api/analytics/track`).
 */
export interface BrowserTrackerOptions {
  /** Required Innflows application ID */
  appId: string;
  /** Optional API base URL (overrides `region`, e.g. `https://analytics.innflows.com`) */
  apiUrl?: string;
  /** Regional endpoint preset: `'global'` (`https://analytics.innflows.com`) or `'cn'` (`https://analytics.innflows.cn`) */
  region?: AnalyticsRegion;
  /** Automatically track initial pageview, SPA route transitions, scroll milestones, clicks, and `page_leave` (default: `true`) */
  autoTrack?: boolean;
  /** Track `<a>` and `<button>` clicks automatically when `autoTrack` is enabled (default: `true`) */
  trackClicks?: boolean;
  /** Track `25% / 50% / 75% / 100%` scroll depth milestones when `autoTrack` is enabled (default: `true`) */
  trackScroll?: boolean;
  /** Track History API (`pushState`/`replaceState`/`popstate`/`hashchange`) SPA route changes (default: `true`) */
  trackSpaRoutes?: boolean;
  /** Automatically emit an `ai_referral` enrichment event when a visitor lands from ChatGPT, Perplexity, Claude, Gemini, etc. (default: `true`) */
  trackAiReferrals?: boolean;
  /** Session inactivity timeout in minutes (default: `30`) */
  sessionTimeoutMinutes?: number;
  /** Enable console debug output (default: `false`) */
  debug?: boolean;
}
