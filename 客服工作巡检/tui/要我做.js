// 「要我做」标记 —— 老板自己在巡检清单上标出来：哪几项卡在他身上（扫码/授权/拍板）
// （黎路遥 2026-12-02 15:0x：「巡检清单是否可以有一个方法就是可以让我自己手动标记需要我做的事情」）
//
// 为什么单独存一个文件、不写进 工具/巡检单.json：
//   巡检单是「今天该跑什么」的定义（谁负责、验收标准），是配置；
//   标记是老板当天的临时判断，会变。混在一起，重生成巡检单时容易把标记冲掉。
// 按天存：`记录/巡检/要我做-YYYY-MM-DD.json`，格式 { "<编号>": { "备注": "", "标于": "HH:MM" } }
const fs = require("node:fs");
const path = require("node:path");

const 记录目录 = "D:/桌面/木婉清/记录/巡检";

function 今天(日期) {
  return 日期 || new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
}

function 文件路径(日期) {
  return path.join(记录目录, `要我做-${今天(日期)}.json`);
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

/** 切换某一项的标记，返回切换后的状态（true=要我做） */
function 切换(编号, 备注 = "", 日期) {
  const 数据 = 读(日期);
  const 键 = String(编号);
  if (数据[键]) {
    delete 数据[键];
    写(数据, 日期);
    return false;
  }
  const 时 = new Date().toLocaleTimeString("zh-CN", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hour12: false });
  数据[键] = { 备注: String(备注 || "").slice(0, 60), 标于: 时 };
  写(数据, 日期);
  return true;
}

/** 今天被标记的编号数组（给看板用） */
function 编号们(日期) {
  return Object.keys(读(日期)).map(Number);
}

function 有条(编号, 日期) {
  return Boolean(读(日期)[String(编号)]);
}

module.exports = { 读, 写, 切换, 编号们, 有条, 文件路径 };
