/**
 * Fastify `onResponse` Lifecycle Plugin Adapter
 */
import { BotIngestForwarder } from './core';
import { BotIngestOptions } from './types';

export interface FastifyLikeRequest {
  id?: string;
  method: string;
  url: string;
  ip?: string;
  headers: Record<string, string | string[] | undefined>;
}

export interface FastifyLikeReply {
  statusCode: number;
}

export interface FastifyLikeInstance {
  addHook(
    name: 'onResponse',
    hook: (request: FastifyLikeRequest, reply: FastifyLikeReply, done: () => void) => void
  ): void;
}

function getHeader(headers: Record<string, string | string[] | undefined>, key: string): string {
  const val = headers[key];
  if (Array.isArray(val)) return val[0] || '';
  return val || '';
}

/**
 * Register AI crawler ingestion on a Fastify instance (`fastify.register(fastifyBotIngest, { ingestKey: '...' })`).
 */
export function fastifyBotIngest(
  fastify: FastifyLikeInstance,
  options: BotIngestOptions = {},
  done?: (err?: Error) => void
): void {
  const forwarder = new BotIngestForwarder(options);
  fastify.addHook('onResponse', (request, reply, hookDone) => {
    try {
      const rawUrl = request.url || '';
      const qIdx = rawUrl.indexOf('?');
      const xff = getHeader(request.headers, 'x-forwarded-for');
      const ip =
        (xff ? xff.split(',')[0].trim() : '') ||
        getHeader(request.headers, 'cf-connecting-ip') ||
        getHeader(request.headers, 'x-real-ip') ||
        request.ip ||
        '';
      const rid =
        getHeader(request.headers, 'x-request-id') ||
        getHeader(request.headers, 'cf-ray') ||
        request.id ||
        undefined;

      forwarder.track({
        rid,
        method: request.method,
        host: (getHeader(request.headers, 'x-forwarded-host') || getHeader(request.headers, 'host')).split(':')[0],
        path: qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl,
        queryString: qIdx >= 0 ? rawUrl.slice(qIdx) : '',
        statusCode: reply.statusCode,
        ip,
        userAgent: getHeader(request.headers, 'user-agent'),
        referer: getHeader(request.headers, 'referer') || undefined,
        timestamp: new Date().toISOString(),
      });
    } catch {
      // Never block response hook
    }
    hookDone();
  });
  if (typeof done === 'function') done();
}
