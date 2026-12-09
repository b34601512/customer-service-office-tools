const { TUI应用 } = require("D:/硅基公司/共享/工具/tui/tuiApp.js");
const { 读快照 } = require("D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/tui/数据快照");
const { 创建页面们, 取最新状态行 } = require("D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/tui/后台漏处理TUI");
const { 造十四店, 空工单 } = require("D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/tests/夹具/十四店.cjs");
const 根 = 造十四店();
let 启动 = 0;
const app = new TUI应用({
  title: "后台售后服务单漏处理检查",
  pages: 创建页面们({ 读数据: () => 读快照(根), 读工单: 空工单, 备注根: 根, 启动巡检: () => { 启动 += 1; return { 子: { pid: 4321, exitCode: null, on() {} }, 日志: "runtime/logs/x.log" }; } }),
  output: { columns: 140, rows: 50, write() {}, on() {}, removeListener() {} },
  statusBarProvider: () => { const 行 = 取最新状态行(app); return 行 ? [行] : []; },
});
app.切换页面(0);
const 看 = () => app.构建帧().map((l) => String(l).replace(/\x1b\[[0-9;]*m/g, "")).map((l) => l.replace(/\s+$/, "")).join("\n");
app.分发按键("f6");
console.log("---第一次F6---");
console.log(看().split("\n").slice(0, 8).join("\n"));
app.分发按键("f6");
console.log("---第二次F6---");
console.log(看().split("\n").slice(0, 8).join("\n"));
console.log("启动次数", 启动);
app.stop();
