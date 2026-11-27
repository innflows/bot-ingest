/**
 * @innflows/bot-ingest/browser — SSR-Safe Frontend SPA, Custom Event & AI Search Referral Analytics SDK
 * Speaks Innflows Analytics `/api/analytics/track` protocol (`navigator.sendBeacon` + `fetch keepalive`).
 */
import { AiReferralAttribution, AnalyticsRegion, BrowserTrackerOptions } from './types';

export const BROWSER_API_BASES: Record<AnalyticsRegion, string> = {
  global: 'https://analytics.innflows.com',
  cn: 'https://analytics.innflows.cn',
};

const AI_REFERRER_RULES: ReadonlyArray<{ platform: string; hostPatterns: RegExp[]; utmPatterns: RegExp[] }> = [
  {
    platform: 'chatgpt',
    hostPatterns: [/(^|\.)chatgpt\.com$/i, /(^|\.)chat\.openai\.com$/i],
    utmPatterns: [/^chatgpt(\.com)?$/i, /^openai$/i],
  },
  {
    platform: 'perplexity',
    hostPatterns: [/(^|\.)perplexity\.ai$/i],
    utmPatterns: [/^perplexity(\.ai)?$/i],
  },
  {
    platform: 'claude',
    hostPatterns: [/(^|\.)claude\.ai$/i],
    utmPatterns: [/^claude(\.ai)?$/i, /^anthropic$/i],
  },
  {
    platform: 'gemini',
    hostPatterns: [/(^|\.)gemini\.google\.com$/i, /(^|\.)bard\.google\.com$/i],
    utmPatterns: [/^gemini$/i],
  },
  {
    platform: 'copilot',
    hostPatterns: [/(^|\.)copilot\.microsoft\.com$/i],
    utmPatterns: [/^copilot$/i, /^bing[-_]?chat$/i],
  },
  {
    platform: 'grok',
    hostPatterns: [/(^|\.)grok\.com$/i],
    utmPatterns: [/^grok(\.com)?$/i],
  },
  {
    platform: 'deepseek',
    hostPatterns: [/(^|\.)chat\.deepseek\.com$/i, /(^|\.)deepseek\.com$/i],
    utmPatterns: [/^deepseek$/i],
  },
  {
    platform: 'doubao',
    hostPatterns: [/(^|\.)doubao\.com$/i],
    utmPatterns: [/^doubao$/i],
  },
  {
    platform: 'kimi',
    hostPatterns: [/(^|\.)kimi\.moonshot\.cn$/i, /(^|\.)kimi\.com$/i],
    utmPatterns: [/^kimi$/i],
  },
  {
    platform: 'qwen',
    hostPatterns: [/(^|\.)chat\.qwen\.ai$/i, /(^|\.)tongyi\.aliyun\.com$/i],
    utmPatterns: [/^qwen$/i, /^tongyi$/i],
  },
  {
    platform: 'you',
    hostPatterns: [/(^|\.)you\.com$/i],
    utmPatterns: [/^you(\.com)?$/i],
  },
  {
    platform: 'phind',
    hostPatterns: [/(^|\.)phind\.com$/i],
    utmPatterns: [/^phind$/i],
  },
];

/**
 * Pure helper to detect whether a browser visit came from an AI search engine or AI assistant
 * via `document.referrer` or URL query parameters (`utm_source=chatgpt.com`, `ref=perplexity`, etc.).
 */
export function detectAiReferrer(referrer = '', queryString = ''): AiReferralAttribution {
  const qs = queryString.startsWith('?') ? queryString.slice(1) : queryString;
  const params = new URLSearchParams(qs);
  const utmSource = params.get('utm_source') || params.get('ref') || null;
  const utmMedium = params.get('utm_medium') || null;
  const utmCampaign = params.get('utm_campaign') || null;

  if (utmSource) {
    for (const rule of AI_REFERRER_RULES) {
      if (rule.utmPatterns.some((re) => re.test(utmSource.trim()))) {
        return {
          isAiReferral: true,
          platform: rule.platform,
          matchedBy: 'utm',
          referrer,
          utmSource,
          utmMedium,
          utmCampaign,
        };
      }
    }
  }

  if (referrer) {
    try {
      const host = new URL(referrer).hostname.toLowerCase();
      for (const rule of AI_REFERRER_RULES) {
        if (rule.hostPatterns.some((re) => re.test(host))) {
          return {
            isAiReferral: true,
            platform: rule.platform,
            matchedBy: 'referrer',
            referrer,
            utmSource,
            utmMedium,
            utmCampaign,
          };
        }
      }
    } catch {
      // Ignore malformed referrer URL
    }
  }

  return {
    isAiReferral: false,
    platform: null,
    matchedBy: null,
    referrer,
    utmSource,
    utmMedium,
    utmCampaign,
  };
}

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

/**
 * SSR-safe Frontend Analytics & AI Search Referral Tracker for React, Next.js, Vue, Nuxt, Astro, Shopify & vanilla web apps.
 */
export class GeoBrowserTracker {
  private readonly apiBase: string;
  private readonly appId: string;
  private readonly autoTrack: boolean;
  private readonly trackClicksOpt: boolean;
  private readonly trackScrollOpt: boolean;
  private readonly trackSpaRoutesOpt: boolean;
  private readonly trackAiReferralsOpt: boolean;
  private readonly sessionTimeoutMs: number;
  private readonly debug: boolean;

  private visitorId = '';
  private sessionId = '';
  private userId: string | null = null;
  private userInfo: Record<string, unknown> | null = null;
  private pageStartTime = Date.now();
  private maxScrollDepth = 0;
  private currentPath = '';
  private currentHref = '';
  private started = false;
  private cleanupFns: Array<() => void> = [];

  constructor(options: BrowserTrackerOptions) {
    const region: AnalyticsRegion = options.region === 'cn' ? 'cn' : 'global';
    this.apiBase = (options.apiUrl || BROWSER_API_BASES[region]).replace(/\/+$/, '');
    this.appId = options.appId || '';
    this.autoTrack = options.autoTrack ?? true;
    this.trackClicksOpt = options.trackClicks ?? true;
    this.trackScrollOpt = options.trackScroll ?? true;
    this.trackSpaRoutesOpt = options.trackSpaRoutes ?? true;
    this.trackAiReferralsOpt = options.trackAiReferrals ?? true;
    this.sessionTimeoutMs = (options.sessionTimeoutMinutes ?? 30) * 60 * 1000;
    this.debug = options.debug ?? false;

    if (isBrowser() && this.appId) {
      this.visitorId = this.getOrCreateVisitorId();
      this.sessionId = this.getOrCreateSessionId();
      this.currentPath = window.location.pathname;
      this.currentHref = window.location.href;
      if (this.autoTrack) {
        this.start();
      }
    }
  }

  public start(): void {
    if (!isBrowser() || !this.appId || this.started) return;
    this.started = true;
    this.pageStartTime = Date.now();
    this.maxScrollDepth = 0;

    this.trackPageView();

    if (this.trackAiReferralsOpt) {
      const attr = this.getAttribution();
      if (attr.isAiReferral && attr.platform) {
        this.trackEvent('ai_referral', {
          aiPlatform: attr.platform,
          matchedBy: attr.matchedBy,
          referrer: attr.referrer,
          utmSource: attr.utmSource,
        });
      }
    }

    const onUnload = () => this.trackPageLeave();
    window.addEventListener('beforeunload', onUnload);
    this.cleanupFns.push(() => window.removeEventListener('beforeunload', onUnload));

    if (this.trackClicksOpt) this.setupClickTracking();
    if (this.trackScrollOpt) this.setupScrollTracking();
    if (this.trackSpaRoutesOpt) this.setupRouteTracking();
  }

  public destroy(): void {
    for (const fn of this.cleanupFns) {
      try {
        fn();
      } catch {
        // ignore
      }
    }
    this.cleanupFns = [];
    this.started = false;
  }

  public setUser(userId: string, userInfo: Record<string, unknown> = {}): void {
    this.userId = userId;
    this.userInfo = userInfo;
    this.log('User set:', userId, userInfo);
  }

  public clearUser(): void {
    this.userId = null;
    this.userInfo = null;
  }

  public getAttribution(): AiReferralAttribution {
    if (!isBrowser()) {
      return detectAiReferrer('', '');
    }
    return detectAiReferrer(document.referrer || '', this.getQueryString());
  }

  public trackPageView(): void {
    if (!isBrowser() || !this.appId) return;
    this.currentPath = window.location.pathname;
    this.currentHref = window.location.href;
    this.sendEvent('pageview');
  }

  public trackPageLeave(explicitPage?: { path: string; url: string }): void {
    if (!isBrowser() || !this.appId) return;
    this.sendEvent(
      'page_leave',
      {
        duration: Math.max(0, Math.round((Date.now() - this.pageStartTime) / 1000)),
        maxScrollDepth: this.maxScrollDepth,
      },
      explicitPage
    );
  }

  public trackEvent(eventType: string, eventData?: Record<string, unknown>): void {
    if (!isBrowser() || !this.appId) return;
    this.sendEvent(eventType, eventData);
  }

  private getQueryString(): string {
    if (!isBrowser()) return '';
    if (window.location.search) return window.location.search;
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?');
    return qIdx >= 0 ? `?${hash.slice(qIdx + 1)}` : '';
  }

  private getOrCreateVisitorId(): string {
    const key = '_ga_visitor_id';
    try {
      const existing = window.localStorage.getItem(key);
      if (existing) return existing;
      const created = `v_${Math.random().toString(36).slice(2, 11)}${Date.now().toString(36)}`;
      window.localStorage.setItem(key, created);
      return created;
    } catch {
      return `v_${generateUuidV4().slice(0, 16)}`;
    }
  }

  private getOrCreateSessionId(): string {
    const key = '_ga_session_id';
    const now = Date.now();
    try {
      const raw = window.sessionStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as { id?: string; timestamp?: number };
        if (parsed.id && parsed.timestamp && now - parsed.timestamp < this.sessionTimeoutMs) {
          window.sessionStorage.setItem(key, JSON.stringify({ id: parsed.id, timestamp: now }));
          return parsed.id;
        }
      }
      const id = generateUuidV4();
      window.sessionStorage.setItem(key, JSON.stringify({ id, timestamp: now }));
      return id;
    } catch {
      return generateUuidV4();
    }
  }

  private setupClickTracking(): void {
    const onClick = (e: MouseEvent) => {
      const rawTarget = e.target as HTMLElement | null;
      if (!rawTarget || typeof rawTarget.closest !== 'function') return;
      const actionable = rawTarget.closest('a, button') as HTMLAnchorElement | HTMLButtonElement | null;
      if (!actionable) return;
      this.trackEvent('click', {
        tag: actionable.tagName,
        text: (actionable.innerText || actionable.textContent || '').trim().slice(0, 60),
        href: 'href' in actionable ? actionable.href : undefined,
      });
    };
    document.addEventListener('click', onClick, true);
    this.cleanupFns.push(() => document.removeEventListener('click', onClick, true));
  }

  private setupScrollTracking(): void {
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const docHeight = document.documentElement.scrollHeight - window.innerHeight;
        if (docHeight > 0) {
          const pct = Math.min(100, Math.round((window.scrollY / docHeight) * 100));
          if (pct > this.maxScrollDepth) {
            const prev = this.maxScrollDepth;
            this.maxScrollDepth = pct;
            for (const milestone of [25, 50, 75, 100]) {
              if (prev < milestone && pct >= milestone) {
                this.trackEvent('scroll', { depth: milestone });
              }
            }
          }
        }
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    this.cleanupFns.push(() => window.removeEventListener('scroll', onScroll));
  }

  private setupRouteTracking(): void {
    const handleRouteChange = () => {
      const nextPath = window.location.pathname;
      if (nextPath === this.currentPath) return;
      this.trackPageLeave({ path: this.currentPath, url: this.currentHref });
      this.pageStartTime = Date.now();
      this.maxScrollDepth = 0;
      this.trackPageView();
    };

    window.addEventListener('popstate', handleRouteChange);
    window.addEventListener('hashchange', handleRouteChange);

    const origPush = window.history.pushState;
    const origReplace = window.history.replaceState;

    window.history.pushState = function (...args) {
      const ret = origPush.apply(window.history, args);
      handleRouteChange();
      return ret;
    };
    window.history.replaceState = function (...args) {
      const ret = origReplace.apply(window.history, args);
      handleRouteChange();
      return ret;
    };

    this.cleanupFns.push(() => {
      window.removeEventListener('popstate', handleRouteChange);
      window.removeEventListener('hashchange', handleRouteChange);
      window.history.pushState = origPush;
      window.history.replaceState = origReplace;
    });
  }

  private sendEvent(
    eventType: string,
    eventData?: Record<string, unknown>,
    explicitPage?: { path: string; url: string }
  ): void {
    try {
      this.sessionId = this.getOrCreateSessionId();
      const payload = {
        appId: this.appId,
        visitorId: this.visitorId,
        sessionId: this.sessionId,
        userId: this.userId,
        userInfo: this.userInfo ? JSON.stringify(this.userInfo) : undefined,
        url: explicitPage?.url || window.location.href,
        path: explicitPage?.path || window.location.pathname,
        pageTitle: document.title,
        referrer: document.referrer,
        queryString: this.getQueryString(),
        userAgent: navigator.userAgent,
        screenResolution: typeof screen !== 'undefined' ? `${screen.width}x${screen.height}` : undefined,
        language: navigator.language,
        eventType,
        eventData: eventData ? JSON.stringify(eventData) : undefined,
      };

      const endpoint = `${this.apiBase}/api/analytics/track`;
      const body = JSON.stringify(payload);

      if (typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([body], { type: 'application/json' });
        navigator.sendBeacon(endpoint, blob);
      } else {
        fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          keepalive: true,
          credentials: 'omit',
        }).catch(() => {});
      }
      this.log('Event sent:', eventType, payload);
    } catch {
      // Never throw inside host page
    }
  }

  private log(...args: unknown[]): void {
    if (this.debug && typeof console !== 'undefined') {
      console.log('[InnflowsAnalytics]', ...args);
    }
  }
}

let singletonTracker: GeoBrowserTracker | null = null;

/**
 * Initialize (or return existing) singleton browser tracker — safe for React 18/19 StrictMode double-invocations & SSR.
 */
export function initBrowserTracker(options: BrowserTrackerOptions): GeoBrowserTracker {
  if (singletonTracker) return singletonTracker;
  singletonTracker = new GeoBrowserTracker(options);
  return singletonTracker;
}

export function getBrowserTracker(): GeoBrowserTracker | null {
  return singletonTracker;
}
