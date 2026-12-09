const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const 配置 = path.join(os.tmpdir(), "22-新鲜度配置-test.json");
fs.writeFileSync(配置, JSON.stringify({ 2201: { 自动刷新秒: 1800, 阈值秒: 21600 } }), "utf8");
process.env.FRESHNESS_CONFIG_PATH = 配置;
const { TUI应用 } = require("D:/硅基公司/共享/工具/tui/tuiApp.js");
const { 读快照 } = require("D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/tui/数据快照");
const { 创建页面们 } = require("D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/tui/后台漏处理TUI");
const { 空工单 } = require("D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/tests/夹具/十四店.cjs");
const 输出 = { columns: 140, rows: 50, write() {}, on() {}, removeListener() {} };
const app = new TUI应用({
  title: "后台售后服务单漏处理检查",
  pages: 创建页面们({ 读数据: () => 读快照(), 读工单: 空工单, 备注根: "D:/桌面/木婉清/记录/子代理-任务/2026-12-08" }),
  output: 输出,
});
app.切换页面(0);
app.分发按键("f11");
console.log("POPUP", Boolean(app.自动刷新弹窗));
console.log(app.构建帧().map((l) => String(l).replace(/\x1b\[[0-9;]*m/g, "")).map((l) => l.replace(/\s+$/, "")).join("\n").split("\n").slice(0, 22).join("\n"));
for (const ch of "1m") app.分发按键(ch);
app.分发按键("enter");
console.log("AFTER", fs.readFileSync(配置, "utf8"));
console.log("提示", app.提示);
fs.rmSync(配置, { force: true });
