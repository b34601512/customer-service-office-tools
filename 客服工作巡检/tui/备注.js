// 「备注」——老板在巡检清单上某一项写一句话，像 issue 一样把疑问挂上去
// （黎路遥 2026-12-02 issue #868 提需求；issue #871 指出第一版三个问题：中文打不进去、Esc 卡死、没弹窗）
//
// ★ 为什么不让人在 TUI 里直接打字：
//   Windows 控制台在 raw mode 下输入法候选框不出现，中文根本打不出来（#871 实测只剩英文）。
//   所以「写」交出去给记事本：按 n 起一个记事本窗口，写完保存关闭，程序读回来。中文、标点、换行都正常。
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
const os = require("node:os");
const { spawnSync } = require("node:child_process");

const 记录目录 = "D:/桌面/木婉清/记录/巡检";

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

/** 记事本写备注：返回保存后的文本；老板关了不保存返回 null（不算改动） */
function 弹窗写(编号, 项名, 原文本, 日期) {
  const 临时 = path.join(os.tmpdir(), `巡检备注-${编号}-${Date.now()}.txt`);
  const 抬头 =
    `# 给「${项名}」写备注（第 ${编号} 项）\n` +
    `# 想说什么直接写在下面。保存并关闭这个窗口，备注就存上了。\n` +
    `# 不想要了就直接关闭窗口、不保存（或者把正文全删空再保存＝删除这条备注）。\n` +
    `# 下面横线以下才是正文，横线以上这些 # 开头的行会被忽略。\n` +
    `${"-".repeat(50)}\n`;
  fs.writeFileSync(临时, 抬头 + (原文本 || ""), "utf8");
  // 用记事本打开并等它关闭：notepad 是同步语义（退出码=关窗），这样不用轮询
  const r = spawnSync("notepad.exe", [临时], { stdio: "ignore", windowsHide: false });
  let 全文 = "";
  try {
    全文 = fs.readFileSync(临时, "utf8");
  } catch {
    return null;
  } finally {
    try {
      fs.unlinkSync(临时);
    } catch {}
  }
  // 去掉抬头里的 # 说明行
  const 正文 = 全文
    .split("\n")
    .filter((行) => !行.startsWith("#") && !/^-{50}$/.test(行))
    .join("\n")
    .trim();
  return 正文;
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

module.exports = { 读, 写, 设, 弹窗写, 追加对话, 改状态, 取, 有条, 编号们, 文件路径 };
