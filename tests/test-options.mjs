// ── 测试用路径解析：仓库任意位置 clone 后都能直接跑 ──────────────
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC_DIR = join(REPO_ROOT, "extension", "src");
import { pathToFileURL } from "node:url";

// ---- 极简 DOM / chrome 桩 ----
class El {
  constructor(id) {
    this.id = id; this.value = ""; this.disabled = false; this._text = "";
    this.children = []; this.handlers = {}; this.style = { setProperty() {} };
    this.type = ""; this.hidden = false; this.attrs = {};
  }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text; }
  appendChild(c) { this.children.push(c); }
  addEventListener(t, h) { (this.handlers[t] ||= []).push(h); }
  fire(t) { for (const h of this.handlers[t] || []) h({ target: this }); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  focus() {} select() {}
}
const els = new Map();
const el = (id) => { if (!els.has(id)) els.set(id, new El(id)); return els.get(id); };
globalThis.document = {
  getElementById: (id) => el(id),
  createElement: (tag) => new El(tag),
  documentElement: { style: { setProperty() {} } },
};
globalThis.window = { confirm: () => true, setTimeout: (fn, ms) => setTimeout(fn, ms), location: { search: "" } };

// 旧值 auto：设置页必须把它显示成 click（下拉里已经没有 auto 这一项了）。
const store = { insight_mode: "auto" };
globalThis.chrome = {
  storage: {
    local: {
      get: async (keys) => {
        const list = Array.isArray(keys) ? keys : [keys];
        const out = {};
        for (const k of list) if (k in store) out[k] = store[k];
        return out;
      },
      set: async (obj) => { Object.assign(store, obj); },
    },
    onChanged: { addListener() {} },
  },
};
let fetchCalls = 0;
globalThis.fetch = async () => {
  fetchCalls += 1;
  throw new Error("设置页的内置口径来自本地 presets.js，不应再请求 host");
};

const URL_ = pathToFileURL(`${SRC_DIR}/options.js`).href;
const presets = await import(pathToFileURL(`${SRC_DIR}/presets.js`).href);
await import(URL_);
await new Promise((r) => setTimeout(r, 80));

let pass = 0, fail = 0;
const check = (name, cond, extra = "") => {
  if (cond) { pass++; console.log(`  ok   ${name}`); }
  else { fail++; console.log(`  FAIL ${name} ${extra}`); }
};
const optionValues = () => el("preset").children.map((c) => c.value);
const optionLabels = () => el("preset").children.map((c) => c.textContent);

console.log("0) 旧值 auto 归一：设置页显示成 click");
check("旧值 auto 回显为 click", el("mode").value === "click", el("mode").value);

console.log("1) 初始下拉（内置 + 新建项）");
const BUILTIN_IDS = presets.PRESETS.map((p) => p.id);
check("6 套内置口径齐全 + 新建项", JSON.stringify(optionValues()) === JSON.stringify([...BUILTIN_IDS, "__new__"]), JSON.stringify(optionValues()));
check("离线可用：没有向 host 取预设", fetchCalls === 0 && !el("status").textContent.includes("取不到预设"), `fetch=${String(fetchCalls)} status=${el("status").textContent}`);
check("默认口径内容来自本地 presets.js", el("system").value === (presets.DEFAULT_SYSTEM ?? presets.PRESETS[0].system), el("system").value.slice(0, 40));

console.log("2) 编辑内置「默认解读」并保存");
el("system").value = "MY_EDITED_DEFAULT";
el("save").fire("click");
await new Promise((r) => setTimeout(r, 30));
check("overrides.default 已记录", store.insight_overrides?.default === "MY_EDITED_DEFAULT", JSON.stringify(store.insight_overrides));
check("insight_system 发的是改后文案", store.insight_system === "MY_EDITED_DEFAULT", store.insight_system);
check("下拉标出「已修改」", optionLabels()[0].includes("已修改"), optionLabels()[0]);

console.log("3) 新建两个自定义口径");
el("preset").value = "__new__"; el("preset").fire("change");
el("presetName").value = "我的口径A"; el("system").value = "AAA"; el("save").fire("click");
await new Promise((r) => setTimeout(r, 20));
el("preset").value = "__new__"; el("preset").fire("change");
el("presetName").value = "我的口径B"; el("system").value = "BBB"; el("save").fire("click");
await new Promise((r) => setTimeout(r, 20));
check("insight_custom 有 2 条", store.insight_custom?.length === 2, JSON.stringify(store.insight_custom));
check("名字与内容都存下", store.insight_custom[0].name === "我的口径A" && store.insight_custom[1].system === "BBB");
check("切到 B 时 insight_system=BBB", store.insight_system === "BBB", store.insight_system);
check("下拉含两个自定义", optionLabels().includes("我的口径A") && optionLabels().includes("我的口径B"));

console.log("4) 切换回内置 tldr");
const TLDR_TEXT = presets.PRESETS.find((p) => p.id === "tldr").system;
el("preset").value = "tldr"; el("preset").fire("change");
await new Promise((r) => setTimeout(r, 20));
check("编辑器载入内置原文", el("system").value === TLDR_TEXT, String(el("system").value.length));
check("名称框对内置禁用", el("presetName").disabled === true);
check("删除按钮对内置禁用", el("deletePreset").disabled === true);

console.log("5) 撤销内置改动");
el("preset").value = "default"; el("preset").fire("change");
await new Promise((r) => setTimeout(r, 20));
check("恢复按钮可用（改过）", el("revertPreset").disabled === false);
el("revertPreset").fire("click");
await new Promise((r) => setTimeout(r, 30));
check("override 已清空", store.insight_overrides?.default === undefined, JSON.stringify(store.insight_overrides));
check("默认口径发空串（用 host 默认）", store.insight_system === "", JSON.stringify(store.insight_system));

console.log("6) 删除一个自定义口径");
el("preset").value = store.insight_custom[1].id; el("preset").fire("change");
el("deletePreset").fire("click");
await new Promise((r) => setTimeout(r, 30));
check("只剩 1 条自定义", store.insight_custom?.length === 1, JSON.stringify(store.insight_custom));
check("选中回到 default", store.insight_preset === "default", store.insight_preset);

console.log("7) 模型服务默认值");
check("默认引擎 auto", el("engine").value === "auto", el("engine").value);
check("默认 API 地址", el("apiUrl").value === presets.DEFAULT_API_URL, el("apiUrl").value);
check("默认 API Key 为空", el("apiKey").value === "", JSON.stringify(el("apiKey").value));
check("默认模型名", el("apiModel").value === presets.DEFAULT_API_MODEL, el("apiModel").value);

console.log("8) 模型服务保存（trim + 落盘）");
el("engine").value = "api";
el("apiUrl").value = "  https://api.example.com/v1  ";
el("apiKey").value = "  sk-abc  ";
el("apiModel").value = "  deepseek-reasoner  ";
el("save").fire("click");
await new Promise((r) => setTimeout(r, 30));
check("insight_engine 存 api", store.insight_engine === "api", store.insight_engine);
check("insight_api_url 已 trim", store.insight_api_url === "https://api.example.com/v1", store.insight_api_url);
check("insight_api_key 已 trim", store.insight_api_key === "sk-abc", store.insight_api_key);
check("insight_api_model 已 trim", store.insight_api_model === "deepseek-reasoner", store.insight_api_model);

console.log("9) 非法/空值回落与「全部恢复默认」不清模型配置");
el("engine").value = "bogus";
el("apiUrl").value = "  ";
el("apiKey").value = "  ";
el("apiModel").value = "";
el("save").fire("click");
await new Promise((r) => setTimeout(r, 30));
check("非法引擎回落 auto", store.insight_engine === "auto", store.insight_engine);
check("空地址回落默认", store.insight_api_url === presets.DEFAULT_API_URL, store.insight_api_url);
check("空 Key 存成空串", store.insight_api_key === "", JSON.stringify(store.insight_api_key));
check("空模型名回落默认", store.insight_api_model === presets.DEFAULT_API_MODEL, store.insight_api_model);
el("engine").value = "api";
el("apiUrl").value = "https://api.example.com/v1";
el("apiKey").value = "sk-keep";
el("apiModel").value = "my-model";
el("save").fire("click");
await new Promise((r) => setTimeout(r, 30));
el("reset").fire("click");
await new Promise((r) => setTimeout(r, 30));
check(
  "全部恢复默认不动模型配置",
  store.insight_engine === "api" &&
    store.insight_api_url === "https://api.example.com/v1" &&
    store.insight_api_key === "sk-keep" &&
    store.insight_api_model === "my-model",
  JSON.stringify({ engine: store.insight_engine, url: store.insight_api_url, key: store.insight_api_key, model: store.insight_api_model }),
);
check("恢复默认后仍不回退去 fetch host 预设", fetchCalls === 0, String(fetchCalls));

console.log("10) 设置页标签与模型字段显隐");
check(
  "默认停在模型标签，其他标签隐藏",
  el("panelModel").hidden === false && el("panelRead").hidden === true && el("panelAppearance").hidden === true,
);
check("模型标签下显示保存按钮", el("save").hidden === false && el("saveNote").hidden === true);
el("tabRead").fire("click");
check(
  "切到解读标签",
  el("panelRead").hidden === false && el("panelModel").hidden === true && el("save").hidden === false,
);
el("tabAppearance").fire("click");
check(
  "切到外观标签后收起保存按钮",
  el("panelAppearance").hidden === false &&
    el("panelModel").hidden === true &&
    el("save").hidden === true &&
    el("saveNote").hidden === false &&
    el("status").hidden === true,
);
check(
  "标签 aria-selected 同步",
  el("tabAppearance").attrs["aria-selected"] === "true" &&
    el("tabModel").attrs["aria-selected"] === "false",
);
el("tabModel").fire("click");
check(
  "切回模型标签后保存按钮恢复",
  el("save").hidden === false && el("status").hidden === false && el("saveNote").hidden === true,
);
el("engine").value = "dsh";
el("engine").fire("change");
check(
  "引擎选本机 DSH 时隐藏内置 API 配置",
  el("apiFields").hidden === true && el("engineNote").textContent.includes("本机 dsh"),
);
el("engine").value = "api";
el("engine").fire("change");
check(
  "引擎选内置 API 时显示配置",
  el("apiFields").hidden === false && el("engineNote").textContent.includes("API Key"),
);
el("engine").value = "auto";
el("engine").fire("change");
check(
  "引擎选自动时显示配置",
  el("apiFields").hidden === false && el("engineNote").textContent.includes("优先"),
);
el("apiKey").type = "password";
el("apiKeyToggle").fire("click");
check("点显示后 Key 改为明文", el("apiKey").type === "text" && el("apiKeyToggle").textContent === "隐藏");
el("apiKeyToggle").fire("click");
check("再点后 Key 恢复密文", el("apiKey").type === "password" && el("apiKeyToggle").textContent === "显示");
check("背景色十六进制回显", el("bgHex").textContent === "#0D1117", el("bgHex").textContent);

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
process.exit(fail === 0 ? 0 : 1);
