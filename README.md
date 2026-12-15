# `@innflows/bot-ingest` — Unified GEO & AEO Web Telemetry SDK

[![CI](https://github.com/innflows/bot-ingest/actions/workflows/ci.yml/badge.svg)](https://github.com/innflows/bot-ingest/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@innflows/bot-ingest.svg)](https://www.npmjs.com/package/@innflows/bot-ingest)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

**[中文接入文档 (`README_CN.md`) →](./README_CN.md)**

`@innflows/bot-ingest` is the official zero-dependency web telemetry SDK maintained by **[Innflows](https://www.innflows.com)** (`www.innflows.com`), a **Generative Engine Optimization (GEO) & Answer Engine Optimization (AEO)** platform.

Traditional browser-only analytics (`gtag.js`, Plausible, PostHog) miss **100% of server-side AI crawler and RAG retrieval fetches** (`OAI-SearchBot`, `GPTBot`, `ChatGPT-User`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`, `Applebot-Extended`) because AI retrievers do not execute client-side JavaScript. Conversely, server logs alone miss **human click-through conversions, scroll depth, and SPA session journeys** arriving from AI answers (`chatgpt.com`, `perplexity.ai`, `claude.ai`, `gemini.google.com`).

`@innflows/bot-ingest` closes both halves in one lightweight, non-blocking package:

1. **Frontend Browser & AI-Referral SDK (`@innflows/bot-ingest/browser`)**: SSR-safe SPA pageviews, scroll depth milestones (`25% / 50% / 75% / 100%`), CTA clicks, custom conversion events, and automatic **AI Search Referral attribution** (`ChatGPT`, `Perplexity`, `Claude`, `Gemini`, `Copilot`, `Grok`, `DeepSeek`, `Doubao`, `Kimi`, `Qwen`).
2. **Server & Edge AI Crawler Ingestion (`/next`, `/edge`, `/express`, `/fastify`)**: Thin-client batched HTTP access log forwarding with idempotent `rid` deduplication and zero-throw fire-and-forget safety.

---

## Installation

```bash
npm install @innflows/bot-ingest
```

---

## Part 1: Frontend Browser & AI Search Referral Tracking (`/browser`)

### React / Next.js App Router (`app/providers.tsx`)

`initBrowserTracker` is SSR-safe and idempotent across React 18/19 `StrictMode` double-mounts:

```tsx
'use client';

import { useEffect } from 'react';
import { initBrowserTracker } from '@innflows/bot-ingest/browser';

export function AnalyticsProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const tracker = initBrowserTracker({
      appId: process.env.NEXT_PUBLIC_INNFLOWS_APP_ID!,
      region: 'global', // 'global' (analytics.innflows.com) or 'cn' (analytics.innflows.cn)
      autoTrack: true,  // SPA routes, scroll milestones, CTA clicks & AI referrals
    });

    // Optional: inspect live AI referral source to personalize onboarding or attach to lead forms
    const attr = tracker.getAttribution();
    if (attr.isAiReferral) {
      console.log('Visitor arrived from AI platform:', attr.platform);
    }
  }, []);

  return <>{children}</>;
}
```

### Custom Conversion Events & User Identification

```ts
import { getBrowserTracker, detectAiReferrer } from '@innflows/bot-ingest/browser';

// Track signups, demo requests, or checkout milestones
getBrowserTracker()?.trackEvent('demo_booked', {
  plan: 'pro',
  aiSource: detectAiReferrer(document.referrer, window.location.search).platform,
});

// Associate authenticated user (optional)
getBrowserTracker()?.setUser('usr_9481', { plan: 'pro', company: 'Acme' });
```

### Zero-Build HTML `<script>` Snippet (Shopify / Webflow / WordPress / Static Sites)

```html
<script async
  src="https://innflows-analytics.s3.ap-southeast-1.amazonaws.com/js/geo-analytics-1.0.0.min.js"
  data-app-id="YOUR_APP_ID"
  data-auto-track="true"></script>
```

---

## Part 2: Server & Edge AI Crawler Log Ingestion

Configure your tenant credentials once via environment variables:

```bash
GEO_BOT_INGEST_KEY="innflows_live_xxxxxxxx"   # Recommended: per-tenant Bearer ingest key
# Optional regional preset: 'global' (default) or 'cn'
GEO_BOT_INGEST_REGION="global"
```

### 1. Next.js `middleware.ts`

```ts
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';
import { createNextBotIngest } from '@innflows/bot-ingest/next';

const ingest = createNextBotIngest({ ignoreStaticAssets: true });

export function middleware(request: NextRequest, event: NextFetchEvent) {
  const pendingFlush = ingest.track(request, 200);
  if (pendingFlush) event.waitUntil(pendingFlush);
  return NextResponse.next();
}
```

### 2. Cloudflare Workers / Hono / Vercel Edge / Astro / Remix (`/edge`)

```ts
import { createCloudflareWorkerBotIngest } from '@innflows/bot-ingest/edge';

const ingest = createCloudflareWorkerBotIngest({
  ingestKey: 'innflows_live_xxxxxxxx',
  ignoreStaticAssets: true,
});

export default {
  async fetch(request: Request, env: unknown, ctx: ExecutionContext): Promise<Response> {
    const response = await fetch(request);
    ingest.track(request, response.status, ctx);
    return response;
  },
};
```

### 3. Express / Connect / Koa (`/express`)

```ts
import express from 'express';
import { botIngest } from '@innflows/bot-ingest/express';

const app = express();
app.use(botIngest({ ignoreStaticAssets: true }));
```

*(For Koa, import `koaBotIngest` from `@innflows/bot-ingest/express`.)*

### 4. Fastify (`/fastify`)

```ts
import Fastify from 'fastify';
import { fastifyBotIngest } from '@innflows/bot-ingest/fastify';

const fastify = Fastify();
fastify.register(fastifyBotIngest, { ignoreStaticAssets: true });
```

### 5. Pure Nginx `mirror` (Zero Application Code)

For static sites or non-Node backends (Java, Go, PHP, Python), mirror AI bot requests directly from Nginx using `$request_id` (`rid`) for idempotent server-side deduplication:

```nginx
location / {
    mirror /_innflows_bot_mirror;
    mirror_request_body off;
    try_files $uri $uri/ /index.html;
}

location = /_innflows_bot_mirror {
    internal;
    proxy_method POST;
    proxy_set_header Content-Type "application/json";
    proxy_set_header Authorization "Bearer YOUR_GEO_BOT_INGEST_KEY";
    proxy_set_body '{"logs":[{"rid":"$request_id","method":"$request_method","host":"$host","path":"$uri","queryString":"$is_args$args","statusCode":200,"ip":"$remote_addr","userAgent":"$http_user_agent","referer":"$http_referer"}]}';
    proxy_pass https://analytics.innflows.com/api/analytics/track-server;
}
```

---

## Companion GEO & AEO Open-Source Tools (`www.innflows.com`)

- [**Free Online Website AI-Readiness Checker**](https://www.innflows.com/tools/ai-readiness-checker) — Zero-install browser check for `robots.txt` AI crawler rules, `/llms.txt` soft-404s, SSR HTML extractability, and `Schema.org` JSON-LD graphs (no signup).
- [**`@innflows/ai-readiness-audit`**](https://github.com/innflows/website-ai-readiness-audit) — Zero-dependency CLI, GitHub Action & 5-Tool MCP Server to audit SSR HTML extractability, probe live Cloudflare/WAF AI crawler blocks, validate/generate `/llms.txt`, and inspect `Schema.org` `@id` entity graphs.
- [**`innflows/awesome-geo-aeo`**](https://github.com/innflows/awesome-geo-aeo) — Curated GEO & AEO reference, 18-bot AI crawler list, production `robots.txt` / `llms.txt` templates & open CSV benchmarks (including the [250-Website AI Crawler & Search Readiness Benchmark](https://www.innflows.com/blog/seo/state-of-ai-crawler-search-readiness-250-website-benchmark-2026) and [8 Technical GEO Audit Tools Compared](https://www.innflows.com/blog/seo/best-technical-geo-ai-readiness-audit-tools-2026)).
- [**`innflows/geo-aeo-papers`**](https://github.com/innflows/geo-aeo-papers) — 2023–2026 academic literature survey (64 annotated KDD/NeurIPS/ICLR/ACL/WWW/arXiv papers & BibTeX).
- [**Innflows GEO Platform**](https://www.innflows.com/platform) ([Innflows on G2](https://www.g2.com/products/innflows/reviews) · [Shopify App Store](https://apps.shopify.com/website-audit)) — Prompt-level AI search citation monitoring, competitor benchmarking & 18-check website AI-readiness optimization.

## License

MIT © [Innflows](https://www.innflows.com)
