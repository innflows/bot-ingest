/**
 * Express / Connect / Koa Server Middleware Adapter
 */
import { BotIngestForwarder } from './core';
import { BotIngestOptions } from './types';

export interface NodeLikeRequest {
  method?: string;
  originalUrl?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

export interface NodeLikeResponse {
  statusCode: number;
  on(event: 'finish', listener: () => void): void;
}

function header(req: NodeLikeRequest, name: string): string {
  const v = req.headers[name];
  if (Array.isArray(v)) return v[0] || '';
  return v || '';
}

function clientIp(req: NodeLikeRequest): string {
  const xff = header(req, 'x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return header(req, 'cf-connecting-ip') || header(req, 'x-real-ip') || req.socket?.remoteAddress || '';
}

function extractRid(req: NodeLikeRequest): string | undefined {
  const raw = header(req, 'x-request-id') || header(req, 'cf-ray') || header(req, 'x-vercel-id') || '';
  return raw || undefined;
}

/**
 * Create an Express / Connect middleware (`app.use(botIngest())`).
 */
export function botIngest(options?: BotIngestOptions) {
  const forwarder = new BotIngestForwarder(options);
  return function botIngestMiddleware(req: NodeLikeRequest, res: NodeLikeResponse, next: () => void): void {
    try {
      res.on('finish', () => {
        const rawUrl = req.originalUrl || req.url || '';
        const qIndex = rawUrl.indexOf('?');
        const path = qIndex >= 0 ? rawUrl.slice(0, qIndex) : rawUrl;
        const queryString = qIndex >= 0 ? rawUrl.slice(qIndex) : '';
        forwarder.track({
          rid: extractRid(req),
          method: req.method,
          host: (header(req, 'x-forwarded-host') || header(req, 'host')).split(':')[0],
          path,
          queryString,
          statusCode: res.statusCode,
          ip: clientIp(req),
          userAgent: header(req, 'user-agent'),
          referer: header(req, 'referer') || undefined,
          timestamp: new Date().toISOString(),
        });
      });
    } catch {
      // Never impact host request lifecycle
    }
    next();
  };
}

/**
 * Create a Koa `async (ctx, next)` middleware (`app.use(koaBotIngest())`).
 */
export function koaBotIngest(options?: BotIngestOptions) {
  const forwarder = new BotIngestForwarder(options);
  return async function koaBotIngestMiddleware(
    ctx: { req: NodeLikeRequest; res: NodeLikeResponse; status: number },
    next: () => Promise<unknown>
  ): Promise<void> {
    await next();
    try {
      const req = ctx.req;
      const rawUrl = req.originalUrl || req.url || '';
      const qIndex = rawUrl.indexOf('?');
      forwarder.track({
        rid: extractRid(req),
        method: req.method,
        host: (header(req, 'x-forwarded-host') || header(req, 'host')).split(':')[0],
        path: qIndex >= 0 ? rawUrl.slice(0, qIndex) : rawUrl,
        queryString: qIndex >= 0 ? rawUrl.slice(qIndex) : '',
        statusCode: ctx.status || ctx.res.statusCode || 200,
        ip: clientIp(req),
        userAgent: header(req, 'user-agent'),
        referer: header(req, 'referer') || undefined,
        timestamp: new Date().toISOString(),
      });
    } catch {
      // Never impact host request lifecycle
    }
  };
}
