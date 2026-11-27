/**
 * @innflows/bot-ingest — Unified GEO & AEO Web Telemetry SDK
 * 1) Server & Edge AI Crawler Ingestion (`/express`, `/next`, `/edge`, `/fastify`)
 * 2) Browser SPA & AI Search Referral Analytics (`/browser`)
 *
 * Maintained by Innflows (https://www.innflows.com)
 */

export * from './types';
export {
  BotIngestForwarder,
  ENDPOINTS,
  BOT_HINTS,
  resolveOptions,
  looksLikeBot,
  shouldIgnorePath,
  normalizeRequestId,
} from './core';
export { botIngest, koaBotIngest } from './express';
export { createNextBotIngest } from './next';
export { createEdgeBotIngest, createCloudflareWorkerBotIngest } from './edge';
export { fastifyBotIngest } from './fastify';
export {
  GeoBrowserTracker,
  BROWSER_API_BASES,
  detectAiReferrer,
  initBrowserTracker,
  getBrowserTracker,
} from './browser';
