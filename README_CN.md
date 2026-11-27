# `@innflows/bot-ingest` — Innflows 前后端一体化 GEO 流量与 AI 爬虫埋点 SDK

**[English Documentation (`README.md`) →](./README.md)**

`@innflows/bot-ingest` 是 **[Innflows](https://www.innflows.com)** 官方维护的零运行时依赖 Web 埋点 SDK，用于打通 **AI 搜索全景三层漏斗（`crawl` 模型爬取 → `fetch` 实时联网检索 → `referral` 真人点击引流与转化）**：

1. **前端浏览器与 AI 引流归因（`@innflows/bot-ingest/browser`）**：SSR 安全，自动采集首屏与 SPA 路由切换（`pushState` / `popstate` / `hashchange`）、页面停留时长、滚动深度（`25% / 50% / 75% / 100%`）、按钮点击、自定义转化事件，并内置 **12 大国内外 AI 平台引流识别**（`ChatGPT`、`Perplexity`、`Claude`、`Gemini`、`Copilot`、`Grok`、`DeepSeek`、`豆包`、`Kimi`、`通义千问` 等）。
2. **服务端与边缘网关 AI 爬虫埋点（`/next`、`/edge`、`/express`、`/fastify`）**：AI 搜索爬虫不会执行浏览器 JS，服务端瘦客户端在边缘宽松预筛后异步批量转发至 `geo-analytics`，支持 `rid` 请求级幂等去重，**零阻塞、零异常外抛**。

---

## 安装

```bash
npm install @innflows/bot-ingest
```

---

## 一、前端浏览器埋点接入（`@innflows/bot-ingest/browser`）

### 1. React / Next.js / Vue / Nuxt 接入

```ts
import { initBrowserTracker } from '@innflows/bot-ingest/browser';

const tracker = initBrowserTracker({
  appId: 'your-app-id',
  // 国际站默认 'global' (https://analytics.innflows.com)
  // 国内站传 'cn' (https://analytics.innflows.cn)
  region: 'global',
  autoTrack: true,
});

// 可选：读取当前访客是否来自 ChatGPT / DeepSeek / Perplexity 等 AI 搜索推荐
const attribution = tracker.getAttribution();
if (attribution.isAiReferral) {
  console.log('AI 引流平台：', attribution.platform);
}

// 可选：上报表单留资、注册或试用等业务转化事件
tracker.trackEvent('lead_submitted', { plan: 'pro', aiPlatform: attribution.platform });
```

### 2. 纯 HTML 一行 `<script>` 接入（无需打包构建）

```html
<script async
  src="https://innflows-analytics.s3.ap-southeast-1.amazonaws.com/js/geo-analytics-1.0.0.min.js"
  data-app-id="your-app-id"
  data-auto-track="true"></script>
```

---

## 二、服务端 / 边缘节点 AI 爬虫日志接入

在环境变量配置租户写入密钥即可自激活（未配置时自动静默 `no-op`）：

```bash
GEO_BOT_INGEST_KEY="innflows_live_xxxxxxxx"
GEO_BOT_INGEST_REGION="global"   # 国际环境填 global，国内火山环境填 cn
```

### 1. Next.js `middleware.ts`

```ts
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';
import { createNextBotIngest } from '@innflows/bot-ingest/next';

const ingest = createNextBotIngest({ ignoreStaticAssets: true });

export function middleware(request: NextRequest, event: NextFetchEvent) {
  const flush = ingest.track(request, 200);
  if (flush) event.waitUntil(flush);
  return NextResponse.next();
}
```

### 2. Cloudflare Workers / Hono / Vercel Edge（`/edge`）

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

### 3. Express / Koa（`/express`）与 Fastify（`/fastify`）

```ts
// Express
import { botIngest } from '@innflows/bot-ingest/express';
app.use(botIngest({ ignoreStaticAssets: true }));

// Koa
import { koaBotIngest } from '@innflows/bot-ingest/express';
app.use(koaBotIngest({ ignoreStaticAssets: true }));

// Fastify
import { fastifyBotIngest } from '@innflows/bot-ingest/fastify';
fastify.register(fastifyBotIngest, { ignoreStaticAssets: true });
```

---

## 配置参数一览（服务端/边缘端）

| 选项 | 环境变量 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `ingestKey` | `GEO_BOT_INGEST_KEY` | `''` | 租户级 Bearer 写入密钥（服务端自动映射绑定的 `appId`） |
| `region` | `GEO_BOT_INGEST_REGION` | `'global'` | `'global'`（`analytics.innflows.com`）或 `'cn'`（`analytics.innflows.cn`） |
| `endpoint` | `GEO_BOT_INGEST_URL` | 按 `region` 自动选择 | 自定义上报接口地址 |
| `appId` | `GEO_BOT_INGEST_APP_ID` | `''` | 兼容期应用 ID |
| `ignoreStaticAssets` | — | `false` | 过滤图片/字体/JS/CSS 静态后缀（始终保留 `/llms.txt`、`/robots.txt`、`.xml`） |
| `ignorePaths` | — | `[]` | 自定义忽略路径前缀（如 `['/_next/static', '/healthz']`） |
| `flushAt` | — | `50` | 缓冲区达到该条数立即发送（Cloudflare Worker 快捷工厂默认为 `1`） |
| `flushIntervalMs` | — | `10000` | 最大攒批时间窗口（毫秒） |

## 许可证

MIT © [Innflows](https://www.innflows.com)
