// 验收：用 TuiApp 默认导出（真共享引擎+真剪贴板）导出客服对比页样本，打印页脚与结果。
const fs = require("fs");
const path = require("path");
const 项目根 = "D:/硅基公司/员工/03.巡检员·霍青桐/专项/9.客服数据自动更新";
const { TuiApp } = require(path.join(项目根, "src/cli/tui/tuiApp.js"));
const 行们 = JSON.parse(fs.readFileSync("D:/桌面/木婉清/记录/子代理-任务/2026-12-11/验收临时/9号样本-客服对比页-ANSI行.json", "utf8"));
const 页面 = {
  key: "6", title: "客服对比数据",
  renderFull() { return 行们.slice(); },
  render() { return 行们.slice(0, 5); },
  footer() { return "页脚"; },
};
const output = { columns: 160, rows: 30, write() {}, on() {}, removeListener() {} };
const app = new TuiApp({ title: "验收", pages: [页面], output, statusBarProvider: () => ["", ""] });
app.running = true;
(async () => {
  const ok = await app.导出当前页PNG("f2");
  console.log("导出ok=", ok);
  console.log("页脚=", app.临时页脚);
  // 从页脚里抠路径
  const m = app.临时页脚.match(/已复制到剪贴板：(\S+)/);
  if (m) console.log("PNG路径=", path.resolve(项目根, m[1]));
})().catch((e) => { console.error(e); process.exit(1); });
