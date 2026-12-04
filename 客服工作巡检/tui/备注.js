// 「备注」——老板在巡检清单上某一项写一句话，像 issue 一样把疑问挂上去
// （黎路遥 2026-12-02 issue #868 提需求；issue #871 指出第一版三个问题：中文打不进去、Esc 卡死、没弹窗）
//
// ★ 怎么写：TUI 里按 n 开的**内联写备注弹窗**（tui/写弹窗.js）。
//   以前是起记事本写正文，老板 2026-12-04（#911）明确不要；旧路径已删，不保留开关。
//   中文打不进终端时，弹窗里 Ctrl+N 开独立小窗（tui/备注输入窗.cjs），或直接粘贴。
//
// ★ 结构按「迷你 issue」设计（老板原话：像 issues 一样，你处理完毕后可以关闭，还有你的回复）：
//   { "<编号>": {
//       "状态": "开" | "已答" | "已关",
//       "写于": "HH:MM",
//       "文本": "老板写的…",
//       "对话": [ { "谁": "老板"|"木婉清", "时": "HH:MM", "文本": "…" } ]
//   } }
//   按天存：`记录/巡检/备注-YYYY-MM-DD.json`
const fs = require("node:fs");
const path = require("node:path");

// 记录目录可用环境变量指到临时目录（单测用）；日常不设，走真实记录目录。
const 记录目录 = process.env.XUNJIAN_RECORDS || "D:/桌面/木婉清/记录/巡检";

function 今天(日期) {
  return 日期 || new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
}

function 文件路径(日期) {
  return path.join(记录目录, `备注-${今天(日期)}.json`);
}

function 读(日期) {
  const p = 文件路径(日期);
  if (!fs.existsSync(p)) return {};
  try {
    const j = JSON.parse(fs.readFileSync(p, "utf8"));
    return j && typeof j === "object" ? j : {};
  } catch {
    return {};
  }
}

function 写(数据, 日期) {
  const p = 文件路径(日期);
  fs.mkdirSync(记录目录, { recursive: true });
  fs.writeFileSync(p, JSON.stringify(数据, null, 2) + "\n", "utf8");
  return p;
}

function 时刻() {
  return new Date().toLocaleTimeString("zh-CN", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hour12: false });
}

/** 设文本（空＝删这条备注）。保留已有对话 */
function 设(编号, 文本, 日期) {
  const 数据 = 读(日期);
  const 键 = String(编号);
  const 净 = String(文本 || "").trim();
  if (!净) {
    delete 数据[键];
    写(数据, 日期);
    return "";
  }
  const 旧 = 数据[键] || { 对话: [] };
  数据[键] = {
    状态: 旧.状态 === "已关" ? "开" : 旧.状态 || "开",
    写于: 时刻(),
    文本: 净,
    对话: Array.isArray(旧.对话) ? 旧.对话 : [{ 谁: "老板", 时: 旧.写于 || 时刻(), 文本: 净 }],
  };
  if (!数据[键].对话.some((x) => x.文本 === 净)) {
    数据[键].对话.push({ 谁: "老板", 时: 时刻(), 文本: 净 });
  }
  写(数据, 日期);
  return 净;
}

/** 追加一句对话（老板追问 / 木婉清回复） */
function 追加对话(编号, 谁, 文本, 日期) {
  const 数据 = 读(日期);
  const 键 = String(编号);
  if (!数据[键]) return null;
  数据[键].对话 = Array.isArray(数据[键].对话) ? 数据[键].对话 : [];
  数据[键].对话.push({ 谁, 时: 时刻(), 文本: String(文本 || "").trim() });
  数据[键].状态 = 谁 === "木婉清" ? "已答" : "开";
  写(数据, 日期);
  return 数据[键];
}

function 改状态(编号, 状态, 日期) {
  const 数据 = 读(日期);
  const 键 = String(编号);
  if (!数据[键]) return null;
  数据[键].状态 = 状态;
  写(数据, 日期);
  return 数据[键];
}

function 取(编号, 日期) {
  return 读(日期)[String(编号)] || null;
}

function 有条(编号, 日期) {
  return Boolean(读(日期)[String(编号)]);
}

function 编号们(日期) {
  return Object.keys(读(日期)).map(Number);
}

module.exports = { 读, 写, 设, 追加对话, 改状态, 取, 有条, 编号们, 文件路径 };
