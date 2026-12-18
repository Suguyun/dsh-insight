// selection-insight — “网页划词 → AI 解读”的 host 半边。
//
// 只做一件事：注册一条本机精确路由 POST /dsh-insight。浏览器扩展把选区文本
// （外加页面 URL/标题）POST 过来，这里用 dsh 自己的 llm 服务生成解读，把纯文本
// 回给扩展。
//
// 为什么是精确路由而不是 /api：同样不必让扩展走 Connection 的 RPC 通道，也就
// 不会碰上“第三方 iframe 带不上 SameSite cookie”的问题——这正是侧栏内嵌 dsh
// 界面那条路踩到的坑。
//
// 注意（DSH 0.2.2+）：Connection 现在会对**所有**匹配到的路由做 Host/Origin
// 围栏，并对默认 auth:"required" 的路由要求登录凭据；过去“精确路由不在围栏内”
// 的前提已不成立。扩展后台的请求带 Origin: chrome-extension://<id>、且不带
// cookie，会被统一拒成 403 forbidden。因此这里显式声明匿名访问，并在
// webserver/authorize 上以 prepend 只为本路由放行 chrome-extension 来源。
//
// 不建会话、不写日志：划词解读是一次性的问答，不该污染任何会话。

import { createAssistantMessage, createUserMessage } from "@deepseek-ai/dsh-llm";

import {
  DEFAULT_SYSTEM,
  DISCUSSION_ADDENDUM,
  MAX_SYSTEM,
  MAX_TEXT,
  MAX_TOKENS,
  PRESETS,
  TIMEOUT_MS,
  TRUNCATED_NOTE,
  buildSelectionPrompt,
  resolveHistory,
  resolveSystem,
} from "../extension/src/presets.js";

export const name = "selection-insight";

// llm 是硬依赖：没有它这个插件没有任何意义。
// webServer 用来挂路由。agentDefaultModel 用 ctx.get 读，缺了也不影响加载。
export const inject = ["webServer", "llm"];

const MAX_BODY = 256 * 1024; // 请求体上限

// 扩展来源的等价写法（Chromium 家族用 chrome-extension:，Edge 也是它）。
const EXTENSION_ORIGIN_SCHEMES = new Set([
  "chrome-extension:",
  "moz-extension:",
  "safari-web-extension:",
]);

export function apply(ctx) {
  // 只为 /dsh-insight 放行浏览器扩展来源（chrome-extension:// 等）。prepend
  // 保证先于 Connection 的默认围栏拿到决策权；其余来源、其余路径一律返回
  // undefined，仍由 Connection 按原策略处理。
  ctx.on(
    "webserver/authorize",
    (request) => {
      if (request?.url?.pathname !== "/dsh-insight") return undefined;
      if (!isExtensionOrigin(headerValue(request.headers, "origin"))) return undefined;
      const address = request?.socket?.remoteAddress;
      if (address !== undefined && !isLoopbackAddress(address)) return undefined;
      return { kind: "allow" };
    },
    { prepend: true },
  );
  ctx.effect(
    () =>
      ctx.webServer.register({
        kind: "exact",
        path: "/dsh-insight",
        // 扩展来源已在上面的 authorize 钩子里单独放行；这里声明匿名，免得
        // 默认的 required 策略还为它找登录 cookie。
        auth: "anonymous",
        handler: (req, res) => {
          // GET = 设置页取「默认口径 + 预设」；POST = 真正解读。
          const run = req.method === "GET" ? () => metadata(res) : () => handle(ctx, req, res);
          Promise.resolve()
            .then(run)
            .catch((error) => {
              // 响应头已经发出去时不能再写，静默收尾即可。
              if (!res.headersSent) fail(res, 500, String(error?.message ?? error));
            });
        },
      }),
    "selection-insight: /dsh-insight route",
  );
}

/** 设置页要的元数据：默认口径、预设列表、长度上限。 */
function metadata(res) {
  ok(res, {
    ok: true,
    defaultSystem: DEFAULT_SYSTEM,
    presets: PRESETS,
    maxSystem: MAX_SYSTEM,
  });
}

async function handle(ctx, req, res) {
  if (req.method !== "POST") return fail(res, 405, "method not allowed");
  if (!isLoopbackRequest(req)) {
    // 把观察到的现场写进错误里：下次不用再靠猜是围栏的哪一条挂的。
    const origin = req.headers.origin ?? "(none)";
    const address = req.socket?.remoteAddress ?? "(unknown)";
    return fail(res, 403, `forbidden (origin=${origin}, addr=${address})`);
  }
  if (ctx.get("agentDefaultModel") === undefined || ctx.get("llm") === undefined) {
    return fail(res, 503, "llm service unavailable");
  }

  const raw = await readBody(req);
  if (raw === undefined) return fail(res, 413, "request body too large");

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return fail(res, 400, "invalid json");
  }

  const text = typeof payload?.text === "string" ? payload.text.trim() : "";
  if (text === "") return fail(res, 400, "empty text");

  const selection = {
    text: text.slice(0, MAX_TEXT),
    truncated: text.length > MAX_TEXT,
    url: stringOr(payload?.url, ""),
    title: stringOr(payload?.title, ""),
  };

  const model = resolveModel(ctx);
  if (model === undefined) return fail(res, 503, "no default model selected");

  const system = resolveSystem(payload?.system);
  const history = resolveHistory(payload);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  req.on("close", () => controller.abort());

  try {
    const result = await generate(ctx, model, selection, system, history, controller.signal);
    if (result.text.trim() === "") return fail(res, 502, "model returned an empty answer");
    // 撞上长度上限时，已经生成的内容仍然有效：照常返回，只在末尾说明一句。
    const text = result.truncated
      ? `${result.text}\n\n${TRUNCATED_NOTE}`
      : result.text;
    ok(res, {
      ok: true,
      text,
      truncated: result.truncated,
      provider: model.provider,
      model: model.model,
    });
  } catch (error) {
    const message = String(error?.message ?? error);
    if (controller.signal.aborted) return fail(res, 504, `timeout or cancelled: ${message}`);
    fail(res, 502, message);
  } finally {
    clearTimeout(timer);
  }
}

/** 用 dsh 自己的 llm 服务跑一次不落会话的调用，累积 text-delta。 */
async function generate(ctx, model, selection, system, history, signal) {
  const prompt = buildSelectionPrompt(selection);

  // 第一条永远是「页面信息 + 选区」；之后是追问讨论的往返。
  // 角色必须用 dsh-llm 的构造函数生成，不要手拼消息对象。
  const messages = [
    createUserMessage({ content: [{ type: "text", text: prompt }], source: { kind: "user" } }),
    ...history.map((turn) =>
      turn.role === "assistant"
        ? createAssistantMessage({
            content: [{ type: "text", text: turn.text }],
            provider: model.provider,
            model: model.model,
          })
        : createUserMessage({
            content: [{ type: "text", text: turn.text }],
            source: { kind: "user" },
          })
    ),
  ];

  const stream = ctx.llm.stream({
    provider: model.provider,
    model: model.model,
    ...(model.reasoningEffort === undefined ? {} : { reasoningEffort: model.reasoningEffort }),
    system: history.length === 0 ? system : `${system}\n\n${DISCUSSION_ADDENDUM}`,
    maxTokens: MAX_TOKENS,
    messages,
    signal,
  });

  let output = "";
  let truncated = false;
  for await (const chunk of stream) {
    if (chunk.type === "text-delta") {
      output += chunk.text;
    } else if (chunk.type === "finish") {
      const kind = chunk.reason.kind;
      // error / aborted 才是真失败。
      if (kind === "error" || kind === "aborted") {
        const failure = chunk.reason.failure;
        throw new Error(failure?.message ?? `model finish: ${kind}`);
      }
      // max-tokens 只是撞上了长度上限：已生成的部分是有效的，照常交出去。
      if (kind === "max-tokens") truncated = true;
    }
  }
  return { text: output, truncated };
}

/** 默认模型来自 agentDefaultModel，与 dsh 界面里那个选择器同源。 */
function resolveModel(ctx) {
  const selection = ctx.get("agentDefaultModel")?.currentSelection?.();
  const provider = stringOr(selection?.provider, "");
  const model = stringOr(selection?.model, "");
  if (provider === "" || model === "") return undefined;
  return {
    provider,
    model,
    reasoningEffort: selection?.reasoningEffort,
  };
}

/** 从 node 的 headers（普通对象）或 Fetch Headers 里取一个头。 */
function headerValue(headers, name) {
  if (headers === undefined || headers === null) return undefined;
  if (typeof headers.get === "function") return headers.get(name) ?? undefined;
  const value = headers[name] ?? headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

function isLoopbackAddress(address) {
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

/** Origin 是否来自浏览器扩展（Chromium 家族用 chrome-extension:，Firefox/Safari 各有自己的 scheme）。 */
function isExtensionOrigin(origin) {
  if (origin === undefined || origin === "") return false;
  try {
    return EXTENSION_ORIGIN_SCHEMES.has(new URL(origin).protocol);
  } catch {
    return false;
  }
}

/** 只接受本机客户端；Origin 存在时必须是扩展来源或与本服务同源（照抄 restart-button 的围栏）。 */
function isLoopbackRequest(req) {
  const address = req.socket?.remoteAddress ?? "";
  if (!isLoopbackAddress(address)) return false;
  const origin = req.headers.origin;
  if (origin === undefined || origin === "") return true;
  let url;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  // 浏览器扩展的请求带 Origin: chrome-extension://<id> —— 它没有 host 能跟服务端
  // 比对，但这是我们要支持的主要调用方（扩展只能由用户自己安装，且 socket 已经
  // 要求是回环地址）。Edge/Chrome 都是 chrome-extension:，另外带上 Firefox/Safari。
  if (EXTENSION_ORIGIN_SCHEMES.has(url.protocol)) return true;
  return url.host === (req.headers.host ?? "");
}

function readBody(req) {
  return new Promise((resolve) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        resolve(undefined);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", () => resolve(undefined));
  });
}

function stringOr(value, fallback) {
  return typeof value === "string" && value !== "" ? value : fallback;
}

function ok(res, body) {
  res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

function fail(res, status, error) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify({ ok: false, error }));
}
