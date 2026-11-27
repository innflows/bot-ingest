import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  BotIngestForwarder,
  ENDPOINTS,
  resolveOptions,
  looksLikeBot,
  shouldIgnorePath,
  normalizeRequestId,
  detectAiReferrer,
  GeoBrowserTracker,
  createEdgeBotIngest,
  createNextBotIngest,
  botIngest,
  fastifyBotIngest,
} = require('../dist/index.js');

test('resolveOptions supports global and cn regional presets', () => {
  const g = resolveOptions({ ingestKey: 'k1' });
  assert.equal(g.endpoint, ENDPOINTS.global);
  assert.equal(g.region, 'global');

  const cn = resolveOptions({ ingestKey: 'k1', region: 'cn' });
  assert.equal(cn.endpoint, ENDPOINTS.cn);
  assert.equal(cn.region, 'cn');
});

test('looksLikeBot & shouldIgnorePath filter static assets while preserving /llms.txt and /robots.txt', () => {
  assert.equal(looksLikeBot('Mozilla/5.0 (compatible; OAI-SearchBot/1.0)'), true);
  assert.equal(looksLikeBot('Mozilla/5.0 (compatible; ClaudeBot/1.0)'), true);
  assert.equal(looksLikeBot('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0'), false);

  const opts = { ignoreStaticAssets: true, ignorePaths: ['/_next/static'] };
  assert.equal(shouldIgnorePath('/assets/logo.png', opts), true);
  assert.equal(shouldIgnorePath('/_next/static/chunks/main.js', opts), true);
  assert.equal(shouldIgnorePath('/llms.txt', opts), false);
  assert.equal(shouldIgnorePath('/llms-full.txt', opts), false);
  assert.equal(shouldIgnorePath('/robots.txt', opts), false);
  assert.equal(shouldIgnorePath('/sitemap.xml', opts), false);
  assert.equal(shouldIgnorePath('/pricing', opts), false);
});

test('normalizeRequestId trims and caps at 64 chars', () => {
  assert.equal(normalizeRequestId(''), undefined);
  assert.equal(normalizeRequestId('  req-123  '), 'req-123');
  assert.equal(normalizeRequestId('a'.repeat(90)).length, 64);
});

test('detectAiReferrer identifies ChatGPT, Perplexity, Claude, Gemini, and DeepSeek via referrer and UTM', () => {
  const r1 = detectAiReferrer('https://chatgpt.com/c/1234', '');
  assert.equal(r1.isAiReferral, true);
  assert.equal(r1.platform, 'chatgpt');
  assert.equal(r1.matchedBy, 'referrer');

  const r2 = detectAiReferrer('', '?utm_source=perplexity.ai&utm_medium=referral');
  assert.equal(r2.isAiReferral, true);
  assert.equal(r2.platform, 'perplexity');
  assert.equal(r2.matchedBy, 'utm');

  const r3 = detectAiReferrer('https://chat.deepseek.com/', '');
  assert.equal(r3.isAiReferral, true);
  assert.equal(r3.platform, 'deepseek');

  const r4 = detectAiReferrer('https://www.google.com/search?q=innflows', '');
  assert.equal(r4.isAiReferral, false);
  assert.equal(r4.platform, null);
});

test('GeoBrowserTracker is SSR-safe when window is undefined', () => {
  const tracker = new GeoBrowserTracker({ appId: 'innflows-test' });
  tracker.trackPageView();
  tracker.trackEvent('signup', { plan: 'starter' });
  assert.equal(tracker.getAttribution().isAiReferral, false);
  tracker.destroy();
});

test('Edge, Next, Express & Fastify adapters batch and forward bot logs with Bearer auth and rid', async () => {
  const captured = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    captured.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ accepted: 1 }), { status: 200 });
  };

  try {
    const edge = createEdgeBotIngest({ ingestKey: 'test_key', flushAt: 1, ignoreStaticAssets: true });
    const req = new Request('https://www.innflows.com/llms.txt?ref=ai', {
      headers: {
        'user-agent': 'Mozilla/5.0; OAI-SearchBot/1.0',
        'cf-ray': '8abc123456-SIN',
        'cf-connecting-ip': '203.0.113.10',
      },
    });
    await edge.track(req, 200);

    assert.equal(captured.length, 1);
    assert.equal(captured[0].headers.Authorization, 'Bearer test_key');
    assert.equal(captured[0].body.logs[0].path, '/llms.txt');
    assert.equal(captured[0].body.logs[0].rid, '8abc123456-SIN');
    assert.equal(captured[0].body.logs[0].ip, '203.0.113.10');

    const next = createNextBotIngest({ appId: 'demo-app', flushAt: 1 });
    await next.track(
      {
        method: 'GET',
        headers: new Headers({ 'user-agent': 'ClaudeBot/1.0', host: 'www.innflows.com:443', 'x-request-id': 'nx-001' }),
        nextUrl: { pathname: '/pricing', searchParams: new URLSearchParams('currency=usd') },
      },
      200
    );
    assert.equal(captured.length, 2);
    assert.equal(captured[1].body.logs[0].appId, 'demo-app');
    assert.equal(captured[1].body.logs[0].rid, 'nx-001');
    assert.equal(captured[1].body.logs[0].queryString, '?currency=usd');

    let finishCb = null;
    const mw = botIngest({ ingestKey: 'k2', flushAt: 1 });
    mw(
      { method: 'GET', originalUrl: '/blog/post-1', headers: { 'user-agent': 'PerplexityBot/1.0', host: 'www.innflows.com' } },
      { statusCode: 200, on: (_ev, fn) => { finishCb = fn; } },
      () => {}
    );
    finishCb();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(captured.length, 3);

    let hookFn = null;
    fastifyBotIngest(
      { addHook: (_name, fn) => { hookFn = fn; } },
      { ingestKey: 'k3', flushAt: 1 },
      () => {}
    );
    hookFn(
      { id: 'req-f1', method: 'GET', url: '/docs', headers: { 'user-agent': 'GPTBot/1.1', host: 'www.innflows.com' } },
      { statusCode: 200 },
      () => {}
    );
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(captured.length, 4);
    assert.equal(captured[3].body.logs[0].rid, 'req-f1');
  } finally {
    globalThis.fetch = origFetch;
  }
});
