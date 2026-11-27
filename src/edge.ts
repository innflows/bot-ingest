/**
 * WinterCG Fetch / Edge Adapter — Cloudflare Workers, Vercel Edge, Hono, Astro, Remix, SvelteKit, Nuxt Nitro, Deno & Bun
 */
import { BotIngestForwarder } from './core';
import { BotIngestOptions } from './types';

export interface EdgeExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

/**
 * Create a Fetch-standard tracker compatible with Cloudflare Workers, Hono, Remix, Astro, Nuxt Nitro, and Vercel Edge.
 * For stateless isolates like Cloudflare Workers where memory does not persist safely across requests, pass `{ flushAt: 1 }`
 * (enabled automatically by `createCloudflareWorkerBotIngest`).
 */
export function createEdgeBotIngest(options?: BotIngestOptions) {
  const forwarder = new BotIngestForwarder(options);

  function track(request: Request, statusCode = 200, ctx?: EdgeExecutionContext): Promise<void> | null {
    try {
      const parsed = new URL(request.url);
      const h = request.headers;
      const xff = h.get('x-forwarded-for') || '';
      const ip = h.get('cf-connecting-ip') || (xff ? xff.split(',')[0].trim() : '') || h.get('x-real-ip') || '';
      const host = (h.get('x-forwarded-host') || h.get('host') || parsed.hostname).split(':')[0];
      const rid = h.get('cf-ray') || h.get('x-request-id') || h.get('x-vercel-id') || undefined;

      const p = forwarder.track({
        rid,
        method: request.method,
        host,
        path: parsed.pathname,
        url: parsed.toString(),
        queryString: parsed.search || '',
        statusCode,
        ip,
        userAgent: h.get('user-agent') || '',
        referer: h.get('referer') || undefined,
        timestamp: new Date().toISOString(),
      });

      if (p && ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(p);
      }
      return p;
    } catch {
      return null;
    }
  }

  return {
    track,
    flush: () => forwarder.flush(),
    forwarder,
  };
}

/**
 * Convenience factory for Cloudflare Workers (`flushAt: 1` by default so `ctx.waitUntil` dispatches within the isolate lifetime).
 */
export function createCloudflareWorkerBotIngest(options?: BotIngestOptions) {
  return createEdgeBotIngest({ flushAt: 1, ...options });
}
