const fs = require("node:fs");
const { TUI应用 } = require("D:/硅基公司/共享/工具/tui/tuiApp.js");
const { 读快照 } = require("D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/tui/数据快照");
const { 创建页面们 } = require("D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/tui/后台漏处理TUI");
const { 造十四店, 空工单 } = require("D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/tests/夹具/十四店.cjs");
const 宽 = Number(process.argv[2] || 140), 高 = Number(process.argv[3] || 50);
const 根 = "D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目";
const 输出 = { columns: 宽, rows: 高, write() {}, on() {}, removeListener() {} };
const app = new TUI应用({ title: "后台售后服务单漏处理检查", pages: 创建页面们({ 读数据: () => 读快照(根), 读工单: 空工单, 备注根: 根 }), output: 输出 });
app.切换页面(0);
const 帧 = app.构建帧().map((l) => String(l).replace(/\x1b\[[0-9;]*m/g, "")).map((l) => l.replace(/\s+$/, "")).join("\n");
fs.writeFileSync(process.argv[4] || `D:/桌面/木婉清/记录/子代理-任务/2026-12-08/帧-${宽}x${高}.txt`, 帧, "utf8");
console.log(帧);

