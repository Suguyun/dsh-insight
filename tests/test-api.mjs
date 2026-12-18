// 内置 API 直连引擎：扩展自己调 OpenAI 兼容接口，不依赖本机 dsh。
// 覆盖：引擎选择（auto/api/dsh）、端点规范化、消息拼装、错误映射、状态文案。
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { readFileSync } from "node:fs";
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = join(REPO_ROOT, "extension", "src");
const tick = (ms) => new Promise((r) => setTimeout(r, ms));

const presets = await import(pathToFileURL(`${SRC_DIR}/presets.js`).href);

// ---- chrome / WebSocket / fetch 桩（与 test-bg-discuss 同款） ----
const store = {};
const listeners = {};
const panelMsgs = [];
const fetches = [];
const apiReply = async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "REPLY" }, finish_reason: "stop" }] }) });
const dshReply = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, text: "REPLY" }) });
let fetchImpl = null;
let dynamicRules = [];
let dnrUpdates = 0;
const reg = (n) => ({ addListener: (fn) => { (listeners[n] ||= []).push(fn); }, removeListener: () => {} });
const lazy = (p) => new Proxy(function () {}, { apply: () => Promise.resolve(undefined), get: (_t, k) => (k === "then" ? undefined : lazy(`${p}.${String(k)}`)) });
const defined = {
  storage: { local: {
    get: async (keys) => { const l = Array.isArray(keys) ? keys : [keys]; const o = {}; for (const k of l) if (k in store) o[k] = store[k]; return o; },
    set: async (o) => { Object.assign(store, o); } },
    onChanged: reg("storage.onChanged") },
  tabs: { query: async () => [], onActivated: reg("t") },
  webNavigation: { onCommitted: reg("w"), onHistoryStateUpdated: reg("h") },
  scripting: { executeScript: async () => [] },
  runtime: { onConnect: reg("runtime.onConnect"), onMessage: reg("runtime.onMessage"), onInstalled: reg("runtime.onInstalled"), sendMessage: async () => ({}), getURL: (p) => `chrome-extension://x/${p}` },
  sidePanel: { setPanelBehavior: async () => undefined },
  declarativeNetRequest: {
    updateDynamicRules: async ({ removeRuleIds = [], addRules = [] } = {}) => {
      dnrUpdates++;
      for (const id of removeRuleIds) dynamicRules = dynamicRules.filter((r) => r.id !== id);
      dynamicRules.push(...addRules);
    },
  },
  debugger: { attach: async () => {}, sendCommand: async () => ({}), detach: async () => {}, onEvent: reg("d") },
};
function wrap(o, p) { return new Proxy(o, { get(t, k) { if (typeof k === "symbol") return t[k];
  if (k in t) { const v = t[k]; return v !== null && typeof v === "object" ? wrap(v, `${p}.${String(k)}`) : v; }
  return lazy(`${p}.${String(k)}`); } }); }
globalThis.chrome = wrap(defined, "chrome");
class FakeWS { static OPEN = 1; static CONNECTING = 0; static CLOSED = 3; static last = null;
  constructor(u) { this.url = u; this.readyState = 1; FakeWS.last = this; setTimeout(() => this.onopen?.(), 0); }
  send() {} close() { this.readyState = 3; } }
globalThis.WebSocket = FakeWS;
globalThis.fetch = async (url, init) => {
  let body = null;
  try { body = init?.body ? JSON.parse(init.body) : null; } catch {}
  const headers = {};
  for (const [k, v] of Object.entries(init?.headers || {})) headers[k.toLowerCase()] = v;
  const call = { url: String(url), body, headers, signal: init?.signal };
  fetches.push(call);
  return fetchImpl ? fetchImpl(call) : String(url).endsWith("/chat/completions") ? apiReply() : dshReply();
};

await import(pathToFileURL(`${SRC_DIR}/background.js`).href);
await tick(120);

for (const fn of listeners["runtime.onConnect"] || []) {
  fn({
    name: "panel",
    onDisconnect: { addListener() {} },
    onMessage: { addListener() {} },
    postMessage: (m) => panelMsgs.push(m),
  });
}

let pass = 0, fail = 0;
const check = (n, c, extra = "") => { if (c) { pass++; console.log(`  ok   ${n}`); } else { fail++; console.log(`  FAIL ${n} ${extra}`); } };
const send = (msg) => new Promise((resolve) => { for (const fn of listeners["runtime.onMessage"] || []) fn(msg, {}, resolve); });
const reset = (patch) => {
  for (const k of Object.keys(store)) delete store[k];
  Object.assign(store, patch);
  fetches.length = 0;
  panelMsgs.length = 0;
};

const DSH = "http://127.0.0.1:3080/dsh-insight";

console.log("1) 默认（auto 且无 key）仍走本机 dsh，行为不变");
reset({ insight_system: "MY_SYSTEM" });
let reply = await send({ type: "interpret", text: "选区", url: "https://e.com", title: "T" });
check("走 /dsh-insight", fetches.length === 1 && fetches[0].url === DSH, fetches[0]?.url);
check("沿用 host 语义：带 system、无 history", fetches[0].body.system === "MY_SYSTEM" && fetches[0].body.history === undefined);
check("回复 ok", reply?.ok === true && reply.text === "REPLY", JSON.stringify(reply));

console.log("2) auto + 有 API Key → 内置 API");
reset({
  insight_engine: "auto",
  insight_api_url: "https://api.deepseek.com/v1",
  insight_api_key: "sk-test",
  insight_api_model: "deepseek-chat",
});
reply = await send({ type: "interpret", text: "选区", url: "https://e.com", title: "T" });
check("走 API 端点（自动补 /chat/completions）", fetches[0]?.url === "https://api.deepseek.com/v1/chat/completions", fetches[0]?.url);
check("带 Bearer 鉴权", fetches[0]?.headers.authorization === "Bearer sk-test", JSON.stringify(fetches[0]?.headers));
check("body: model/max_tokens/stream=false", fetches[0]?.body.model === "deepseek-chat" && fetches[0]?.body.max_tokens === presets.MAX_TOKENS && fetches[0]?.body.stream === false, JSON.stringify(fetches[0]?.body));
check("messages[0] = 默认 system", fetches[0]?.body.messages[0].role === "system" && fetches[0]?.body.messages[0].content === presets.DEFAULT_SYSTEM);
check("messages[1] = user 划词提示", fetches[0]?.body.messages[1].role === "user" && fetches[0]?.body.messages[1].content === "页面：T\nhttps://e.com\n选中的文字：\n```\n选区\n```", fetches[0]?.body.messages[1].content);
check("只有 2 条消息（无历史）", fetches[0]?.body.messages.length === 2);
check("解析 choices[0].message.content", reply?.ok === true && reply.text === "REPLY", JSON.stringify(reply));

console.log("3) 地址规范化（各种写法与非法值）");
const tryUrl = async (apiUrl) => {
  reset({ insight_engine: "api", insight_api_url: apiUrl, insight_api_key: "sk" });
  reply = await send({ type: "interpret", text: "X", url: "", title: "" });
  return { reply, call: fetches[0] };
};
let r = await tryUrl("https://api.deepseek.com");
check("裸域名 → /chat/completions", r.call?.url === "https://api.deepseek.com/chat/completions", r.call?.url);
r = await tryUrl("https://api.deepseek.com/");
check("带尾斜杠", r.call?.url === "https://api.deepseek.com/chat/completions", r.call?.url);
r = await tryUrl("https://x.com/v1/chat/completions");
check("已是完整端点不重复追加", r.call?.url === "https://x.com/v1/chat/completions", r.call?.url);
r = await tryUrl("  https://x.com/v1/  ");
check("首尾空白 trim", r.call?.url === "https://x.com/v1/chat/completions", r.call?.url);
for (const bad of ["ftp://x.com", "不是 URL", "file:///tmp/x"]) {
  r = await tryUrl(bad);
  check(`非法地址被拒：${bad}`, fetches.length === 0 && r.reply?.ok === false && /API 地址无效/.test(r.reply?.error || ""), JSON.stringify(r.reply));
}
r = await tryUrl("");
check("空地址回落默认 https://api.deepseek.com", r.call?.url === "https://api.deepseek.com/chat/completions", r.call?.url);

console.log("4) 划词文本超过 12000 截断 + 追问带补充说明");
const long = "字".repeat(13000);
reset({
  insight_engine: "api",
  insight_api_url: "https://api.deepseek.com",
  insight_api_key: "sk",
  insight_api_model: "m",
});
reply = await send({ type: "interpret", text: long, url: "https://e.com", title: "T" });
const u1 = fetches[0]?.body.messages[1].content || "";
check("超长文本截断到 12000", u1.includes("(选区过长，已截断)") && u1.includes("字".repeat(12000)) && !u1.includes("字".repeat(12001)), String(u1.length));
reply = await send({ type: "interpret", text: "选区", url: "https://e.com", title: "T", history: [{ role: "assistant", text: "首次解读" }, { role: "user", text: "追问" }] });
const msgs = fetches[1]?.body.messages || [];
check("追问：system 追加 DISCUSSION_ADDENDUM", msgs[0]?.content?.includes(presets.DISCUSSION_ADDENDUM) && msgs[0]?.content?.startsWith(presets.DEFAULT_SYSTEM), msgs[0]?.content?.slice(-80));
check("追问：消息顺序 system → user → assistant → user", msgs.length === 4 && msgs[2].role === "assistant" && msgs[2].content === "首次解读" && msgs[3].role === "user" && msgs[3].content === "追问", JSON.stringify(msgs.map((m) => m.role)));
reply = await send({ type: "interpret", text: "选区", url: "https://e.com", history: [{ role: "system", text: "x" }, { role: "user", text: "  " }, { role: "user", text: "ok" }] });
const msgs2 = fetches[2]?.body.messages || [];
check("追问：非法/空历史被过滤", msgs2.length === 3 && msgs2[2].content === "ok", JSON.stringify(msgs2));

console.log("5) 自定义口径与模型名校验");
reset({ insight_engine: "api", insight_api_url: "https://api.deepseek.com", insight_api_key: "sk", insight_system: "  我的口径  " });
reply = await send({ type: "interpret", text: "X", url: "", title: "" });
check("自定义 system 经 resolveSystem（trim）", fetches[0]?.body.messages[0].content === "我的口径", fetches[0]?.body.messages[0].content);
check("空模型名回落默认", fetches[0]?.body.model === presets.DEFAULT_API_MODEL, fetches[0]?.body.model);

console.log("6) 错误映射");
const failWith = async (impl) => {
  reset({ insight_engine: "api", insight_api_url: "https://api.deepseek.com", insight_api_key: "sk", insight_api_model: "m" });
  fetchImpl = impl;
  reply = await send({ type: "interpret", text: "X", url: "", title: "" });
  fetchImpl = null;
  return reply;
};
reply = await failWith(async () => ({ ok: false, status: 500, json: async () => ({ error: { message: "boom" } }) }));
check("HTTP 500 + error.message", reply?.ok === false && reply.error === "模型接口错误（HTTP 500）：boom", reply?.error);
reply = await failWith(async () => ({ ok: false, status: 401, json: async () => ({ error: "bad key" }) }));
check("HTTP 401 + 字符串 error", reply?.ok === false && reply.error === "模型接口错误（HTTP 401）：bad key", reply?.error);
reply = await failWith(async () => ({ ok: false, status: 502, json: async () => { throw new Error("html"); } }));
check("HTTP 502 非 JSON 响应", reply?.ok === false && reply.error === "模型接口错误（HTTP 502）", reply?.error);
reply = await failWith(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "   " }, finish_reason: "stop" }] }) }));
check("空回答", reply?.ok === false && reply.error === "模型没有返回内容", reply?.error);
reply = await failWith(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "前半" }, finish_reason: "length" }] }) }));
check("finish_reason=length 追加截断提示", reply?.ok === true && reply.text === `前半\n\n${presets.TRUNCATED_NOTE}`, JSON.stringify(reply));
reply = await failWith(async () => { throw new TypeError("Failed to fetch"); });
check("网络异常", reply?.ok === false && /连不上模型接口（.*Failed to fetch）/.test(reply.error), reply?.error);

console.log("6b) 裸域名 404 自动回退 /v1/chat/completions");
const bare = async (status1, status2) => {
  reset({ insight_engine: "api", insight_api_url: "http://gw.example.com", insight_api_key: "sk", insight_api_model: "m" });
  let n = 0;
  fetchImpl = async () => {
    n++;
    const status = n === 1 ? status1 : status2;
    return status === 200
      ? { ok: true, status, json: async () => ({ choices: [{ message: { content: "OK" }, finish_reason: "stop" }] }) }
      : { ok: false, status, json: async () => null };
  };
  reply = await send({ type: "interpret", text: "X", url: "", title: "" });
  fetchImpl = null;
  return { reply, calls: [...fetches] };
};
let b = await bare(404, 200);
check(
  "404 → 重试 /v1/chat/completions 并成功",
  b.reply?.ok === true && b.reply.text === "OK" && b.calls.length === 2 &&
    b.calls[0].url === "http://gw.example.com/chat/completions" &&
    b.calls[1].url === "http://gw.example.com/v1/chat/completions",
  JSON.stringify({ reply: b.reply, urls: b.calls.map((c) => c.url) }),
);
check(
  "两次请求体与鉴权一致",
  b.calls[0]?.body?.model === "m" && b.calls[0]?.headers.authorization === "Bearer sk" &&
    JSON.stringify(b.calls[0]?.body) === JSON.stringify(b.calls[1]?.body) &&
    b.calls[1]?.headers.authorization === "Bearer sk",
);
b = await bare(404, 404);
check("两次都 404 时返回错误", b.reply?.ok === false && b.reply.error === "模型接口错误（HTTP 404）" && b.calls.length === 2, JSON.stringify(b.reply));
b = await bare(500, 200);
check("非 404 不重试", b.reply?.ok === false && b.calls.length === 1, JSON.stringify({ reply: b.reply, n: b.calls.length }));
reset({ insight_engine: "api", insight_api_url: "http://gw.example.com/v1", insight_api_key: "sk", insight_api_model: "m" });
let hits = 0;
fetchImpl = async () => { hits++; return { ok: false, status: 404, json: async () => null }; };
reply = await send({ type: "interpret", text: "X", url: "", title: "" });
fetchImpl = null;
check("已是 /v1 路径时 404 不重复请求", hits === 1 && reply?.ok === false, `hits=${hits}`);

console.log("7) 引擎选择：显式 api 缺 key 不回退 dsh；显式 dsh 有 key 也不走 API");
reset({ insight_engine: "api", insight_api_url: "https://api.deepseek.com", insight_api_model: "m" });
reply = await send({ type: "interpret", text: "X", url: "", title: "" });
check("显式 api 缺 key：直接报错且不发请求", fetches.length === 0 && reply?.ok === false && /未配置 API Key/.test(reply.error || ""), JSON.stringify(reply));
reset({ insight_engine: "dsh", insight_api_url: "https://api.deepseek.com", insight_api_key: "sk", insight_api_model: "m" });
reply = await send({ type: "interpret", text: "X", url: "", title: "" });
check("显式 dsh 有 key：仍走本机 dsh", fetches.length === 1 && fetches[0].url === DSH, fetches[0]?.url);
reset({ insight_engine: "auto" });
reply = await send({ type: "interpret", text: "X", url: "", title: "" });
check("auto 无 key：回落 dsh", fetches.length === 1 && fetches[0].url === DSH, fetches[0]?.url);
reset({ insight_engine: "乱写", insight_api_key: "sk", insight_api_url: "https://api.deepseek.com", insight_api_model: "m" });
reply = await send({ type: "interpret", text: "X", url: "", title: "" });
check("非法引擎值按 auto 处理（有 key → API）", fetches.length === 1 && fetches[0].url === "https://api.deepseek.com/chat/completions", fetches[0]?.url);

console.log("8) 状态广播（侧栏状态栏文案随引擎变化）");
if (FakeWS.last) { FakeWS.last.readyState = 3; FakeWS.last.onclose?.(); }
await tick(20);
const changed = (patch) => {
  for (const k of Object.keys(store)) delete store[k];
  Object.assign(store, patch);
  panelMsgs.length = 0;
  for (const fn of listeners["storage.onChanged"] || []) fn(Object.fromEntries(Object.keys(patch).map((k) => [k, { newValue: patch[k] }])), "local");
};
const lastStatus = async () => { await tick(30); return [...panelMsgs].reverse().find((m) => m.type === "status"); };
changed({ insight_engine: "api", insight_api_key: "sk", insight_api_url: "https://api.deepseek.com", insight_api_model: "m" });
let st = await lastStatus();
check("api + key 状态", st?.kind === "ok" && st?.text === "内置 API 已就绪（本机 DSH 未连接）", JSON.stringify(st));
changed({ insight_engine: "api" });
st = await lastStatus();
check("api 无 key 状态", st?.kind === "warn" && st?.text === "内置 API 未配置 — 打开设置填写 API Key", JSON.stringify(st));
changed({ insight_engine: "auto" });
st = await lastStatus();
check("auto 无 key 且 ws 断：桥接未连接", st?.kind === "warn" && st?.text === "桥接未连接 — dsh web 是否已启动？", JSON.stringify(st));
changed({ insight_engine: "auto", insight_api_key: "sk", insight_api_url: "https://api.deepseek.com", insight_api_model: "m" });
st = await lastStatus();
check("auto 有 key 状态", st?.kind === "ok" && st?.text === "内置 API 已就绪（本机 DSH 未连接）", JSON.stringify(st));
panelMsgs.length = 0;
for (const fn of listeners["storage.onChanged"] || []) fn({ unrelated_key: { newValue: 1 } }, "local");
await tick(30);
check("无关设置变更不触发状态广播", panelMsgs.length === 0, JSON.stringify(panelMsgs));

console.log("9) 网关来源围栏：按配置的 API origin 用 DNR 移除 Origin");
const manifest = JSON.parse(readFileSync(join(REPO_ROOT, "extension", "manifest.json"), "utf8"));
check("manifest 申请 declarativeNetRequest 权限", manifest.permissions.includes("declarativeNetRequest"));
const originRe = (url) => {
  const u = new URL(url);
  return `^${u.origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/`;
};
reset({
  insight_engine: "api",
  insight_api_url: "http://llmapi.bilibili.co/v1",
  insight_api_key: "sk",
  insight_api_model: "m",
});
reply = await send({ type: "interpret", text: "X", url: "", title: "" });
let rule = dynamicRules.find((r) => r.id === 1);
check("llmapi 规则已安装且只保留一条", dynamicRules.length === 1 && rule?.condition?.regexFilter === originRe("http://llmapi.bilibili.co/v1"), JSON.stringify(dynamicRules));
check(
  "规则动作是移除请求头 origin（xmlhttprequest）",
  rule?.action?.type === "modifyHeaders" &&
    rule?.action?.requestHeaders?.some((h) => h.header === "origin" && h.operation === "remove") &&
    rule?.condition?.resourceTypes?.includes("xmlhttprequest"),
  JSON.stringify(rule),
);
const llmapiRe = new RegExp(rule.condition.regexFilter);
check(
  "规则只匹配配置的 origin（含端口/路径边界）",
  llmapiRe.test("http://llmapi.bilibili.co/v1/chat/completions") &&
    !llmapiRe.test("http://llmapi.bilibili.co.evil.com/v1/chat/completions") &&
    !llmapiRe.test("http://llmapiXbilibiliXco/v1/chat/completions") &&
    !llmapiRe.test("https://other.example.com/v1/chat/completions"),
);
const prevUpdates = dnrUpdates;
reply = await send({ type: "interpret", text: "X", url: "", title: "" });
check("同一 origin 重复请求不重复改写规则", dnrUpdates === prevUpdates, `${prevUpdates} → ${dnrUpdates}`);
reset({
  insight_engine: "api",
  insight_api_url: "http://127.0.0.1:8080/v1",
  insight_api_key: "sk",
  insight_api_model: "m",
});
reply = await send({ type: "interpret", text: "X", url: "", title: "" });
rule = dynamicRules.find((r) => r.id === 1);
check("API 地址切换后旧规则被替换", dynamicRules.length === 1 && rule?.condition?.regexFilter === originRe("http://127.0.0.1:8080/v1"), JSON.stringify(dynamicRules));
const localRe = new RegExp(rule.condition.regexFilter);
check("带端口的 origin 精确匹配（不同端口不匹配）", localRe.test("http://127.0.0.1:8080/chat/completions") && !localRe.test("http://127.0.0.1:9090/chat/completions") && !localRe.test("http://127.0.0.1:80800/x"));
reset({ insight_engine: "api", insight_api_url: "ftp://bad.example.com", insight_api_key: "sk", insight_api_model: "m" });
reply = await send({ type: "interpret", text: "X", url: "", title: "" });
check("非法 API 地址移除全部动态规则", dynamicRules.length === 0, JSON.stringify(dynamicRules));
const beforeChange = dnrUpdates;
changed({ insight_engine: "api", insight_api_url: "https://changed.example.com/v1", insight_api_key: "sk", insight_api_model: "m" });
await tick(30);
rule = dynamicRules.find((r) => r.id === 1);
check(
  "设置变更触发规则同步（无需发请求）",
  dnrUpdates === beforeChange + 1 && dynamicRules.length === 1 && rule?.condition?.regexFilter === originRe("https://changed.example.com/v1"),
  JSON.stringify({ dnrUpdates, beforeChange, dynamicRules }),
);

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
process.exit(fail === 0 ? 0 : 1);
