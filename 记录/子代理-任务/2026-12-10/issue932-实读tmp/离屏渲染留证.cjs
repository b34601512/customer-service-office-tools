// 离屏渲染留证（不碰真实窗口）：
//  A) 今日真实状态：无金山快照 -> 空说明原文
//  B) 复算快照（今日旧油 8 行转矩阵分析所得，临时目录）-> 单表渲染原文（去色）
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
process.env.XUNJIAN_RECORDS = fs.mkdtempSync(path.join(os.tmpdir(), "932-渲染-备注-"));
const 金山 = require("D:/桌面/木婉清/客服工作巡检/tui/金山ERP未审核.js");
const 项详情 = require("D:/桌面/木婉清/客服工作巡检/tui/项详情.js");
const { 造明细页 } = require("D:/桌面/木婉清/客服工作巡检/tui/明细TUI.js");
const 去色 = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, "");
const 渲染 = (数) => 去色(造明细页({ 标题: 数.标题, 取数据: () => 数 }).render({ columns: 170, contentHeight: 45, 选中: 0 }).join("\n"));

// A 今日真实
const 真实 = 项详情.取详情(3);
fs.writeFileSync(path.join(__dirname, "离屏A-今日无快照原文.txt"), 渲染(真实), "utf8");

// B 复算快照
const 旧 = JSON.parse(fs.readFileSync("D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/runtime/未审核-20261210-091726.json", "utf8"));
const 矩阵 = [["单号", "平台", "店铺", "支付时间", "金额", "平台单号"], ...旧.全部未审核.map((r) => [r.单号, r.平台, r.店铺, r.支付时间, r.金额, r.平台单号])];
const 快照 = 金山.分析矩阵(矩阵, { 读取时间: new Date(), 今天: new Date(), 已知例外表: 金山.读已知例外表() });
const 目录 = fs.mkdtempSync(path.join(os.tmpdir(), "932-渲染-快照-"));
const 今天紧凑 = new Date().toLocaleDateString("sv-SE").replace(/-/g, "");
fs.writeFileSync(path.join(目录, `未审核金山-${今天紧凑}-120000.json`), JSON.stringify(快照));
const 原 = 项详情.来源表["3"].目录;
项详情.来源表["3"].目录 = 目录;
try {
  const 数 = 项详情.取详情(3);
  fs.writeFileSync(path.join(__dirname, "离屏B-复算8行单表原文.txt"), 渲染(数), "utf8");
  console.log("计数文:", 数.计数文);
  console.log("来源注:", 数.来源注);
} finally {
  项详情.来源表["3"].目录 = 原;
}
console.log("已写 离屏A/离屏B 原文到实读tmp");
