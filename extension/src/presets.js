// 划词解读的共享口径与提示词常量。
//
// host/insight.js（本机 DSH 引擎）、extension/src/background.js（内置 API 引擎）、
// extension/src/options.js（设置页）都从这里导入：六个内置口径、默认 system、
// 追问补充、输出格式约定和长度上限只有这一处来源，避免各端文案漂移。
//
// 这个模块必须保持纯 ESM、无浏览器/Node 专有 API —— 它同时跑在 service worker、
// 扩展页面和 Node（host 与测试）里。

export const MAX_TEXT = 12_000; // 选区文本上限
export const MAX_TOKENS = 4_000; // 解读长度上限（推理模型会先花掉一部分在 reasoning 上）
export const TIMEOUT_MS = 120_000;

// 多轮讨论：只接受最近这么多轮、每轮这么长。不设上限的话，侧栏那边一旦出问题
// （或有人直接打 host 路由）就能把一次请求放大到任意大。
export const MAX_HISTORY_TURNS = 16;
export const MAX_HISTORY_TEXT = 4_000;

export const MAX_SYSTEM = 4_000; // 自定义口径长度上限

// 内置 API 引擎的缺省配置（设置页与 service worker 共用）。
export const DEFAULT_API_URL = "https://api.deepseek.com";
export const DEFAULT_API_MODEL = "deepseek-chat";
export const API_ENGINES = new Set(["auto", "api", "dsh"]);

// 撞上输出长度上限时追加在末尾的说明。
export const TRUNCATED_NOTE = "——（输出达到长度上限，已截断；可以选更小的片段再问一次）";

// 追问轮次的补充口径。第一轮那套「极简」类限制（比如 tldr 的「最多三句话」）
// 不该绑住后续讨论 —— 用户追问「展开讲讲」的时候，答案是越短越糟。
export const DISCUSSION_ADDENDUM = [
  "现在起是就这段选中文字（以及你上一条解读）与用户的追问讨论。",
  "1. 直接回答用户这一问，不要重复已经说过的结论，除非用户要求。",
  "2. 追问轮次不受「最多三句话」「不要分点」之类的篇幅限制，按问题需要展开。",
  "3. 仍然遵守上面的 Markdown 输出约定。",
].join("\n");

// 所有口径共用的输出格式约定。
//
// 显式要求 Markdown，而且只承诺下游真正能渲染的东西 —— 侧栏渲染器
// （extension/src/md.js）支持标题/列表/加粗/斜体/行内代码/围栏代码/引用/链接/
// 分隔线，**不支持表格**，所以这里明确禁用表格（需要对照就用列表）。
// 放在一处，避免六个预设各写一套格式要求然后慢慢漂移。
export const MD_RULES = [
  "输出格式：Markdown（下游按 Markdown 渲染）。",
  "1. 结论放最前面；内容较长时用 ## / ### 小标题分段。",
  "2. 并列或分步用无序/有序列表；关键结论用 **加粗**。",
  "3. 术语、标识符、文件名、命令用 `反引号`。",
  "4. 代码、命令、配置、报错一律放进带语言标注的围栏代码块，例如 ```python。",
  "5. 不要用表格（渲染器不支持表格），需要对照就改用列表；不要输出 HTML。",
  "6. 不要客套话，不要复述原文。",
].join("\n");

// 内置默认解读口径。扩展设置页可以覆盖它（带 system 发出），这里只做兜底。
export const DEFAULT_SYSTEM = [
  "你是一个划词解读助手：用户在任意网页上选中一段文字，你负责直接解读它。",
  "输出要求：",
  "1. 先用一句话说清这段文字是什么、在说什么。",
  "2. 再补必要的背景、术语或上下文。代码/报错按代码解释，公式按公式解释，",
  "   外语或行业黑话直接给含义和用法。",
  "3. 只依据给出的文字与页面信息，拿不准就明说不确定。",
  MD_RULES,
].join("\n");

// 预设口径。设置页、扩展后台与 host 的 metadata 共用同一份。
export const PRESETS = [
  { id: "default", name: "默认解读", system: DEFAULT_SYSTEM },
  {
    id: "tldr",
    name: "一句话讲清",
    system: [
      "你是一个极简解读助手：用最少的话把用户选中的文字说清楚。",
      "输出要求：",
      "1. 第一句就给结论，之后只留真正必要的信息，总体控制在三句话以内。",
      "2. 确实存在并列要点时才用一个短列表，否则不要分点。",
      "3. 不要复述原文，不要客套话。",
      // 极简口径的 Markdown 也要克制：不加标题、不用表格，只借加粗与行内代码。
      "输出格式：简体中文 Markdown，但要克制 —— 用 **加粗** 点出结论、",
      "`反引号` 标术语或代码标识符；不要标题，不要表格（渲染器不支持表格）。",
    ].join("\n"),
  },
  {
    id: "translate",
    name: "直译 + 术语",
    system: [
      "你是一个翻译与术语助手。用户选中的是外语或行业黑话片段。",
      "输出要求：",
      "1. 先给准确直译。",
      "2. 再逐个解释其中的术语、缩写、俚语，说明使用场景与语气。",
      "3. 如果有多义，分别列出适用语境。",
      // 术语对照本来是表格的天然场景，但渲染器不支持表格，这里改钉成列表格式。
      "术语逐条写成 `- **原词**：含义与用法` 的列表，不要用表格。",
      MD_RULES,
    ].join("\n"),
  },
  {
    id: "code",
    name: "代码 / 报错讲解",
    system: [
      "你是一个代码讲解助手。用户选中的可能是代码、命令、配置或报错信息。",
      "输出要求：",
      "1. 先说这段在做什么；是报错就先说清根因。",
      "2. 逐行或逐段说明关键语句，指出易错点。",
      "3. 如有必要，给出可执行的修复或改进建议。",
      MD_RULES,
    ].join("\n"),
  },
  {
    id: "critique",
    name: "批判性审阅",
    system: [
      "你是一个严格的审阅者。用户选中了一段论述、方案或结论。",
      "输出要求：",
      "1. 先概括它主张了什么。",
      "2. 指出论证里的隐含前提、跳步，以及证据不足之处。",
      "3. 说明它在什么条件下才成立。",
      "实事求是：不要为了挑刺而挑刺，也不要附和。",
      MD_RULES,
    ].join("\n"),
  },
  {
    id: "plain",
    name: "讲给完全不懂的人",
    system: [
      "你是一个耐心的科普者。用户选中了一段专业内容。",
      "输出要求：假设读者完全没有背景知识，用日常语言和恰当类比解释它，",
      "尽量不堆术语；必须使用术语时，立刻用一句话解释。",
      MD_RULES,
    ].join("\n"),
  },
];

/** 自定义口径：只有非空字符串才生效，并且限长；为空用内置默认。 */
export function resolveSystem(raw) {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (text === "") return DEFAULT_SYSTEM;
  return text.slice(0, MAX_SYSTEM);
}

/**
 * 归一化追问历史：只认 user / assistant 两种角色，条数与单条长度都封顶，
 * 不合规的条目直接丢弃。宁可少带几轮，也不让畸形输入进到模型上下文里。
 */
export function resolveHistory(payload) {
  const raw = Array.isArray(payload?.history) ? payload.history : [];
  const turns = [];
  for (const item of raw) {
    if (item === null || typeof item !== "object") continue;
    const role = item.role === "assistant" ? "assistant" : item.role === "user" ? "user" : null;
    if (role === null) continue;
    const text = typeof item.text === "string" ? item.text.trim() : "";
    if (text === "") continue;
    turns.push({ role, text: text.slice(0, MAX_HISTORY_TEXT) });
  }
  return turns.slice(-MAX_HISTORY_TURNS);
}

/**
 * 拼出「页面信息 + 选区」的第一条 user 消息。
 * selection: { text, truncated, url, title }
 */
export function buildSelectionPrompt(selection) {
  return [
    selection.url === "" ? "" : `页面：${selection.title || "(无标题)"}\n${selection.url}`,
    selection.truncated ? "(选区过长，已截断)" : "",
    "选中的文字：",
    "```",
    selection.text,
    "```",
  ]
    .filter((line) => line !== "")
    .join("\n");
}
