/**
 * Next.js Middleware Adapter (App Router & Pages Router)
 */
import { BotIngestForwarder } from './core';
import { BotIngestOptions } from './types';

export interface NextLikeRequest {
  method: string;
  headers: { get(name: string): string | null };
  nextUrl: {
    pathname: string;
    searchParams: { toString(): string };
  };
}

export function createNextBotIngest(options?: BotIngestOptions) {
  const forwarder = new BotIngestForwarder(options);

  function track(request: NextLikeRequest, statusCode = 200): Promise<void> | null {
    try {
      const xff = request.headers.get('x-forwarded-for') || '';
      const ip = xff
        ? xff.split(',')[0].trim()
        : request.headers.get('cf-connecting-ip') || request.headers.get('x-real-ip') || '';
      const host = (request.headers.get('x-forwarded-host') || request.headers.get('host') || '').split(':')[0];
      const qs = request.nextUrl.searchParams.toString();
      const rid =
        request.headers.get('x-request-id') ||
        request.headers.get('cf-ray') ||
        request.headers.get('x-vercel-id') ||
        undefined;

      return forwarder.track({
        rid,
        method: request.method,
        host,
        path: request.nextUrl.pathname,
        queryString: qs ? `?${qs}` : '',
        statusCode,
        ip,
        userAgent: request.headers.get('user-agent') || '',
        referer: request.headers.get('referer') || undefined,
        timestamp: new Date().toISOString(),
      });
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
