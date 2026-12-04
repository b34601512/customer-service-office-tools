// 群通知回读 —— 页面要能看见「这条今天到底在群里通知过没有」（黎路遥 2026-12-02 14:5x）
//
// 为什么单独一个模块：5号 呼损页、改单表、补差表 都要这同一个判断，
//   各写一遍必然三套口径（一套认私聊、一套认群、一套认时间），老板看到的就是三个答案。
// 真源只有一个：工具/企微/.state/发消息台账.jsonl（企微发送工具自己记的，退出码 0 才算发成功）。
const fs = require("node:fs");
const path = require("node:path");

const 默认台账 = "D:/桌面/木婉清/工具/企微/.state/发消息台账.jsonl";

function 读台账(路径 = 默认台账) {
  if (!fs.existsSync(路径)) return [];
  let 文;
  try {
    文 = fs.readFileSync(路径, "utf8");
  } catch {
    return [];
  }
  const 行们 = [];
  for (const 行 of 文.split("\n")) {
    const s = 行.trim();
    if (!s) continue;
    try {
      行们.push(JSON.parse(s));
    } catch {
      /* 坏行跳过，不让一行坏数据毁掉整页 */
    }
  }
  return 行们.sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")));
}

function 北京时间(值) {
  if (!值) return "";
  const d = new Date(值);
  if (Number.isNaN(d.getTime())) return String(值).slice(11, 16);
  return d.toLocaleTimeString("zh-CN", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hour12: false });
}

function 今天(日期) {
  return 日期 || new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
}

/**
 * 查某个关键词今天在某个群发过没有。
 * @param {string} 关键词  正文开头里要出现的词（如「改单表」「补差表」「呼损」）
 * @param {string} 群名    精确群名（售前群 / 售后群 / 客服群）
 * @param {object} 选项    { 日期, 台账 }
 * @returns {{已发:boolean, 时间:string, 艾特:string, 退出码:number, 原文:string}}
 */
function 查(关键词, 群名, 选项 = {}) {
  const 日 = 今天(选项.日期);
  const 命中 = 读台账(选项.台账).filter(
    (r) => String(r.at || "").startsWith(日) && String(r.目标 || "").trim() === 群名 && String(r.开头 || "").includes(关键词),
  );
  const 末 = 命中[命中.length - 1];
  if (!末) return { 已发: false, 时间: "", 艾特: "", 退出码: -1, 原文: "" };
  // 台账里的 at 是 UTC（…T01:13:05.083Z），直接截串会显示 01:13，比北京时间早 8 小时。
  // 老板看的是北京时间，这里统一转成 Asia/Shanghai。
  const 时 = 北京时间(末.at);
  const 艾特 = (String(末.开头 || "").match(/@\s*([^\s（(，,【]+)/) || [])[1] || "";
  return { 已发: Number(末.退出码 || 0) === 0, 时间: 时, at: String(末.at || ""), 艾特, 退出码: Number(末.退出码 ?? -1), 原文: String(末.开头 || "") };
}

/**
 * 一句话文案，页面直接用。
 * 选项.数据时间 / 选项.行数 是 issue #898 加的：页面上的明细文件比通知新时，
 * 那一刻的通知属于**上一轮**，不能写成「已发」让老板以为本轮也通知过了。
 *   0 行：「本轮 0 行，无需通知；上一轮 09:48 通知过 @某人」
 *   N 行：「本轮 N 行还没通知；上一次通知 09:48（上一轮）」
 */
function 文案从查(得, 群名, 选项 = {}) {
  const 行数 = Number.isFinite(选项.行数) ? 选项.行数 : null;
  const 数据时 = 选项.数据时间 ? new Date(选项.数据时间).getTime() : null;
  const 通知时 = 得 && 得.at ? new Date(得.at).getTime() : null;
  const 上一轮 = Boolean(通知时 && 数据时 && 通知时 < 数据时);
  const 谁 = 得 && 得.艾特 ? ` @${得.艾特}` : "";
  if (!得 || !得.时间) {
    if (行数 === 0) return `今天没发；本轮 0 行，无需通知`;
    return `今天没发` + (行数 > 0 ? `（本轮 ${行数} 行还没通知）` : "");
  }
  if (行数 === 0) {
    const 轮次 = 上一轮 ? "上一轮 " : "";
    const 动作 = 得.已发 ? "通知过" : "发送失败";
    return `本轮 0 行，无需通知；${轮次}${得.时间}${谁 ? ` ${动作}${谁}` : ` ${动作}`}（${群名}）`;
  }
  if (上一轮) {
    const 本轮 = 行数 === null ? "本轮" : `本轮 ${行数} 行`;
    return `${本轮}还没通知；上一次通知 ${得.时间}（上一轮${谁} · ${群名}）`;
  }
  if (!得.已发) return `发送失败 ${得.时间}（${群名}）` + (行数 > 0 ? `；本轮 ${行数} 行还没通知` : "");
  return `已发 ${得.时间}` + 谁 + `（${群名}）` + (行数 === 0 ? "；本轮 0 行" : "");
}

function 文案(关键词, 群名, 选项 = {}) {
  return 文案从查(查(关键词, 群名, 选项), 群名, 选项);
}

module.exports = { 读台账, 查, 文案, 文案从查, 默认台账 };
