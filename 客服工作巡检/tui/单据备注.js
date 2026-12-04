// 「单据备注」——老板在订单级明细上针对某一张单写一句话，像 issue 一样往来（issue #902(b)）。
//
// 老板原话：「要实现那种【后台售后服务单漏处理检查】项目里可以针对对应订单备注的功能，
//   这样我就可以针对某个订单发起疑问了，这样你可以直接回复某个订单什么问题。」
//
// ★ 为什么不复用 tui/备注.js：那份是**按巡检项编号**存的（一项一句话，给总览用）；
//   这里是**按 项编号 + 单号**存的（同一项里每张单各有一串往来），混在一个文件里必然互相踩。
//
// ★ 为什么不让人在 TUI 里直接打字：Windows 控制台 raw mode 下输入法候选框不出现，中文打不出来。
//   写正文交给记事本：按 n 起记事本，写完关掉，程序读回来（跟 22号 界面备注、本仓 备注.js 同一套）。
//
// 结构（迷你 issue，字段与 备注.js 一致）：
//   { "6|3316605818054008763": {
//       "状态": "开" | "已答" | "已关",
//       "写于": "HH:MM",
//       "文本": "老板写的…",
//       "对话": [ { "谁": "老板"|"木婉清", "时": "HH:MM", "文本": "…" } ]
//   } }
// 按天存：`记录/巡检/单据备注-YYYY-MM-DD.json`
//
// 命令行（木婉清用；TUI 只是读写同一份文件）：
//   node tui/单据备注.js --列 [--天 2]
//   node tui/单据备注.js --回 <项编号> <单号> "回复内容"
//   node tui/单据备注.js --关 <项编号> <单号>
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawn } = require("node:child_process");

const 记录目录 = process.env.XUNJIAN_RECORDS || "D:/桌面/木婉清/记录/巡检";

function 今天(日期) {
  return 日期 || new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
}

function 时刻() {
  return new Date().toLocaleTimeString("zh-CN", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hour12: false });
}

function 文件路径(日期) {
  return path.join(记录目录, `单据备注-${今天(日期)}.json`);
}

// issue #906：各表对「这一行的单是哪张」叫法不一样——改单表叫「平台订单号」、补差表叫「订单号」、
//   交接表叫「单号」。只认「单号」会把有订单号列的页判成「没有单号列」，按单备注整页不可用。
//   顺序就是优先级：同一页里既有「单号」又有「订单号」时，取更具体的「单号」。
const 单号候选列 = ["单号", "订单号", "平台订单号", "订单编号", "订单ID"];

/** 列名归一：全角转半角、去括号注释（如「订单号（平台）」）、去空格、不分大小写 */
function 规范列名(名) {
  return String(名 ?? "")
    .normalize("NFKC")
    .replace(/\([^)]*\)/g, "")
    .replace(/\s+/g, "")
    .toLowerCase();
}

/** 在列头里找单号列，返回下标；-1＝一个候选列都没有。传 [{文}] 或 ["列名"] 都认。 */
function 找单号列(列头们) {
  const 头们 = (Array.isArray(列头们) ? 列头们 : []).map((h) =>
    规范列名(h && typeof h === "object" && "文" in h ? h.文 : h),
  );
  for (const 候选 of 单号候选列) {
    const 位 = 头们.indexOf(规范列名(候选));
    if (位 >= 0) return 位;
  }
  return -1;
}

/** 一条单据的唯一键：项编号 + 单号（单号去空格；空单号不许写，免得一条备注串到所有空行） */
function 键(项编号, 单号) {
  const 单 = String(单号 ?? "").trim();
  if (!单) throw new Error("单据备注：没有单号，写不了");
  return `${Number(项编号)}|${单}`;
}

function 拆键(串) {
  const 位 = String(串 || "").indexOf("|");
  if (位 < 0) return { 编号: null, 单号: String(串 || "") };
  return { 编号: Number(String(串).slice(0, 位)), 单号: String(串).slice(位 + 1) };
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

// 先写临时文件再改名：写到一半崩了不会留下半截 JSON（22号 界面备注踩过这个坑）
function 写(数据, 日期) {
  const p = 文件路径(日期);
  fs.mkdirSync(记录目录, { recursive: true });
  const 临时 = `${p}.tmp`;
  fs.writeFileSync(临时, JSON.stringify(数据, null, 2) + "\n", "utf8");
  fs.renameSync(临时, p);
  return p;
}

/** 设文本（空＝删这条备注）。保留已有对话；「已关」的再写就重新打开 */
function 设(项编号, 单号, 文本, 日期) {
  const 数据 = 读(日期);
  const k = 键(项编号, 单号);
  const 净 = String(文本 || "").trim();
  if (!净) {
    delete 数据[k];
    写(数据, 日期);
    return "";
  }
  const 旧 = 数据[k] || { 对话: [] };
  数据[k] = {
    状态: 旧.状态 === "已关" ? "开" : 旧.状态 || "开",
    写于: 时刻(),
    文本: 净,
    对话: Array.isArray(旧.对话) ? 旧.对话 : [{ 谁: "老板", 时: 旧.写于 || 时刻(), 文本: 净 }],
  };
  if (!数据[k].对话.some((x) => x.文本 === 净)) {
    数据[k].对话.push({ 谁: "老板", 时: 时刻(), 文本: 净 });
  }
  写(数据, 日期);
  return 净;
}

/** 追加一句对话（老板追问 / 木婉清回复） */
function 追加对话(项编号, 单号, 谁, 文本, 日期) {
  const 数据 = 读(日期);
  const k = 键(项编号, 单号);
  if (!数据[k]) return null;
  数据[k].对话 = Array.isArray(数据[k].对话) ? 数据[k].对话 : [];
  数据[k].对话.push({ 谁, 时: 时刻(), 文本: String(文本 || "").trim() });
  数据[k].状态 = 谁 === "木婉清" ? "已答" : "开";
  写(数据, 日期);
  return 数据[k];
}

function 改状态(项编号, 单号, 状态, 日期) {
  const 数据 = 读(日期);
  const k = 键(项编号, 单号);
  if (!数据[k]) return null;
  数据[k].状态 = 状态;
  写(数据, 日期);
  return 数据[k];
}

function 取(项编号, 单号, 日期) {
  try {
    return 读(日期)[键(项编号, 单号)] || null;
  } catch {
    return null;
  }
}

function 有条(项编号, 单号, 日期) {
  return Boolean(取(项编号, 单号, 日期));
}

function 条目们(日期) {
  return Object.entries(读(日期)).map(([k, v]) => ({ 键: k, ...拆键(k), ...v }));
}

// ── 记事本小窗（异步：TUI 那边界面不许卡） ─────────────────────────────
const 抬头分隔 = "-".repeat(50);

function 提示抬头(项名, 项编号, 单号) {
  return (
    `# 给单号 ${单号} 写备注（${项名 || "第 " + 项编号 + " 项"}）\n` +
    `# 想说什么直接写在下面。保存并关闭这个窗口，备注就存上了。\n` +
    `# 不想要了就直接关闭窗口、不保存（或者把正文全删空再保存＝删除这条备注）。\n` +
    `# 下面横线以下才是正文，横线以上这些 # 开头的行会被忽略。\n` +
    `${抬头分隔}\n`
  );
}

/** 去掉抬头里的 # 说明行，只留正文 */
function 去抬头(全文) {
  return String(全文 || "")
    .split("\n")
    .filter((行) => !行.startsWith("#") && !new RegExp(`^${抬头分隔}$`).test(行))
    .join("\n")
    .trim();
}

/**
 * 起记事本写正文，关窗后回调。
 * 完成(正文文本, 退出码, 错误)；正文为空串＝删这条。
 */
function 记事本写({ 项编号, 项名, 单号, 原文本, 完成 }, 日期) {
  const 临时 = path.join(os.tmpdir(), `单据备注-${项编号}-${Date.now()}.txt`);
  fs.writeFileSync(临时, 提示抬头(项名, 项编号, 单号) + (原文本 || ""), "utf8");
  const 收尾 = (码, 错) => {
    let 正文 = "";
    try {
      正文 = 去抬头(fs.readFileSync(临时, "utf8"));
    } catch {
      /* 读不到就按空处理，下面会回报失败 */
    } finally {
      try {
        fs.unlinkSync(临时);
      } catch {}
    }
    if (typeof 完成 === "function") 完成(正文, 码, 错 || null);
  };
  let 子;
  try {
    子 = spawn("notepad.exe", [临时], { stdio: "ignore", windowsHide: false });
  } catch (错) {
    收尾(-1, 错);
    return null;
  }
  子.on("error", (错) => 收尾(-1, 错));
  子.on("exit", (码) => 收尾(码, null));
  return 子;
}

function 天数们(天 = 2) {
  const 出 = [];
  const 今 = new Date();
  for (let i = 0; i < 天; i += 1) 出.push(new Date(今.getTime() - i * 86400000).toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" }));
  return 出;
}

function 项名表() {
  const 表 = {};
  try {
    const 单 = require("D:/桌面/木婉清/工具/巡检单.json");
    for (const 棒 of 单.棒 || []) for (const x of 棒.项 || []) if (x.编号 != null && x.名) 表[String(x.编号)] = x.名;
    for (const x of 单.单外项 || []) if (x.编号 != null && x.名) 表[String(x.编号)] = x.名;
  } catch {}
  return 表;
}

function 主() {
  const 参 = process.argv.slice(2);
  if (参.includes("--列")) {
    let 天 = 2;
    const 位 = 参.indexOf("--天");
    if (位 >= 0) 天 = Number(参[位 + 1]) || 2;
    const 名 = 项名表();
    let 数 = 0;
    for (const d of 天数们(天)) {
      const 条们 = 条目们(d);
      if (!条们.length) continue;
      console.log(`── ${d} ──`);
      for (const x of 条们) {
        if (x.状态 === "已关") continue;
        数 += 1;
        console.log(`  [第${x.编号}项 ${名[String(x.编号)] || ""}] 单号 ${x.单号}　${x.状态}　${x.写于 || ""}`);
        for (const 句 of x.对话 || []) console.log(`       ${句.谁} ${句.时 || ""}：${句.文本}`);
      }
    }
    if (!数) console.log(`最近 ${天} 天没有单据备注`);
    return;
  }
  const 回 = 参.indexOf("--回");
  if (回 >= 0) {
    const 编号 = 参[回 + 1];
    const 单号 = 参[回 + 2];
    const 文本 = 参.slice(回 + 3).join(" ").trim();
    if (!编号 || !单号 || !文本) {
      console.error("用法：node tui/单据备注.js --回 <项编号> <单号> \"回复内容\"");
      process.exit(2);
    }
    const 今天条 = 追加对话(编号, 单号, "木婉清", 文本);
    const 条 = 今天条 || (() => {
      // 老板可能昨天写的：往前找 7 天，找到就在原文件那天追加
      for (const d of 天数们(7)) if (取(编号, 单号, d)) return 追加对话(编号, 单号, "木婉清", 文本, d);
      return null;
    })();
    if (!条) {
      console.error(`没找到 第${编号}项 单号 ${单号} 的备注`);
      process.exit(1);
    }
    console.log(`已回复 第${编号}项 ${单号}`);
    return;
  }
    const 关 = 参.indexOf("--关");
  if (关 >= 0) {
    const 编号 = 参[关 + 1];
    const 单号 = 参[关 + 2];
    let 条 = 改状态(编号, 单号, "已关");
    if (!条) {
      for (const d of 天数们(7)) {
        条 = 改状态(编号, 单号, "已关", d);
        if (条) break;
      }
    }
    if (!条) {
      console.error(`没找到 第${编号}项 单号 ${单号} 的备注`);
      process.exit(1);
    }
    console.log(`已关掉 第${编号}项 ${单号}`);
    return;
  }
  console.log("用法：node tui/单据备注.js --列 [--天 2] | --回 <项编号> <单号> \"回复\" | --关 <项编号> <单号>");
}

if (require.main === module) 主();

module.exports = {
  记录目录,
  单号候选列,
  规范列名,
  找单号列,
  今天,
  时刻,
  文件路径,
  键,
  拆键,
  读,
  写,
  设,
  追加对话,
  改状态,
  取,
  有条,
  条目们,
  去抬头,
  提示抬头,
  记事本写,
};
