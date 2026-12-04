// 「手工完成」标记 —— 老板自己在巡检清单上标：这一项我人工做完了
// （黎路遥 2026-12-02 16:3x issue #865：「巡检清单要能支持我手动修改状态，比如补差表　待处理 2 条，我已经完成了，要我能手动标记」）
//
// 为什么不在数据层改：补差表那 2 条还在金山表里，程序读出来的就是「待处理 2 条」。
// 老板要的是「我已经处理过了」这件事记下来，而不是去篡改真实数据——真实数据永远只说真话，
// 人工判断另存一处，看板显示时叠加。数据真变了，标记自动失效（见 有效()）。
//
// 按天存：`记录/巡检/手工完成-YYYY-MM-DD.json`
//   格式 { "<编号>": { "说明": "补差表 2 条我处理了", "标于": "HH:MM", "当时实况": "待处理 2 条" } }
const fs = require("node:fs");
const path = require("node:path");

const 记录目录 = "D:/桌面/木婉清/记录/巡检";

function 今天(日期) {
  return 日期 || new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
}

function 文件路径(日期) {
  return path.join(记录目录, `手工完成-${今天(日期)}.json`);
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

/** 切换某一项的「手工完成」，返回切换后的状态（true=已手工标完成） */
function 切换(编号, 说明 = "", 当时实况 = "", 日期) {
  const 数据 = 读(日期);
  const 键 = String(编号);
  if (数据[键]) {
    delete 数据[键];
    写(数据, 日期);
    return false;
  }
  数据[键] = { 说明: String(说明 || "").slice(0, 60), 标于: 时刻(), 当时实况: String(当时实况 || "").slice(0, 60) };
  写(数据, 日期);
  return true;
}

function 编号们(日期) {
  return Object.keys(读(日期)).map(Number);
}

function 取(编号, 日期) {
  return 读(日期)[String(编号)] || null;
}

function 有条(编号, 日期) {
  return Boolean(读(日期)[String(编号)]);
}

module.exports = { 读, 写, 切换, 编号们, 取, 有条, 文件路径 };
