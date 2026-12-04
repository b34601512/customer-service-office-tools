// issue #900 一键重跑某一项：只跑这一项、异步不卡界面、失败给真实错误 + 完整日志。
// 跑：node --test 客服工作巡检/tests/重跑.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { EventEmitter } = require("node:events");

const 项目 = path.join(__dirname, "..");
const 重跑 = require("../tui/重跑");
const 项详情 = require("../tui/项详情");

test("#900 待处理数：明细有行＝行数；今天文件在且真 0 条＝0；没有明细才看进度", () => {
  assert.equal(重跑.待处理数({ 文件: "x.json", 行们: [[1], [2], [3]] }, null), 3);
  assert.equal(重跑.待处理数({ 文件: "x.json", 行们: [] }, { 待办数: 9 }), 0, "文件在且 0 条不能被进度数字盖掉");
  assert.equal(重跑.待处理数(null, { 待办数: 2 }), 2);
  assert.equal(重跑.待处理数(null, { 文: "待处理 5 条" }), 5);
  assert.equal(重跑.待处理数(null, { 文: "2/2" }), null);
  assert.equal(重跑.待处理数(null, null), null);
});

test("#900 子进程输出前面混了别的字，也能从最后一行拿到结果", () => {
  const 得 = 重跑.解析("警告：随便一句\n" + 重跑.标记 + '{"编号":6,"状态":"ok"}\n');
  assert.equal(得.编号, 6);
  assert.equal(重跑.解析("什么都没有"), null);
});

test("#900 错误压成一行且截断，完整内容留给日志", () => {
  assert.equal(重跑.一行("a\n\n b\tc"), "a b c");
  const 长 = 重跑.一行("错".repeat(300), 20);
  assert.equal([...长].length, 20);
  assert.ok(长.endsWith("…"));
});

test("#900 子进程只跑一项：编号 6 跑出来的行数 = 取详情(6) 的行数", () => {
  const 详情 = 项详情.取详情(6);
  const r = spawnSync(process.execPath, [path.join(项目, "tui", "重跑子进程.cjs"), "6"], {
    cwd: 项目,
    encoding: "utf8",
    timeout: 60000,
  });
  const 得 = 重跑.解析(r.stdout);
  assert.ok(得, `子进程没给结果：stdout=${r.stdout} stderr=${r.stderr}`);
  assert.equal(得.状态, "ok", 得.错);
  assert.equal(得.编号, 6);
  assert.equal(得.项名, "交接跟进表商品退回核对");
  assert.equal(得.待处理数, 详情.行们.length);
  assert.ok(得.检测 && 得.检测.状态, "没带产物新鲜度检测结果");
});

test("#900 没有判据的编号必须失败并说清原因，不许假装跑过", () => {
  const r = spawnSync(process.execPath, [path.join(项目, "tui", "重跑子进程.cjs"), "999"], {
    cwd: 项目,
    encoding: "utf8",
    timeout: 60000,
  });
  const 得 = 重跑.解析(r.stdout);
  assert.equal(得.状态, "失败");
  assert.match(得.错, /检测表里没有这一项/);
});

test("#900 重跑日志按天落盘，成功/失败都写", () => {
  const 日 = "1999-01-01";
  const 文件 = 重跑.日志路径(日);
  const 备份 = fs.existsSync(文件) ? fs.readFileSync(文件, "utf8") : null;
  try {
    fs.rmSync(文件, { force: true });
    重跑.写日志("OK [6] 试写", 日);
    重跑.写日志("FAIL [6] 试写失败 错：boom", 日);
    const 文 = fs.readFileSync(文件, "utf8");
    assert.match(文, /OK \[6\] 试写/);
    assert.match(文, /FAIL \[6\] 试写失败 错：boom/);
  } finally {
    fs.rmSync(文件, { force: true });
    if (备份 !== null) fs.writeFileSync(文件, 备份, "utf8");
  }
});

test("#900 总览按 R：先显示「正在重跑」，回来后显示结果并刷新总览（异步不卡界面）", async () => {
  const 共享 = "D:/硅基公司/共享/工具/tui";
  const { TUI应用 } = require(path.join(共享, "tuiApp.js"));
  const TUI = require("../tui/总巡检TUI");

  const out = new EventEmitter();
  out.columns = 150;
  out.rows = 45;
  out.帧 = [];
  out.write = (s) => out.帧.push(s);
  const app = new TUI应用({
    title: "t",
    pages: [TUI.造清单页()],
    output: out,
    statusBarProvider: () => ["x"],
  });
  app.running = true;
  app.lastFrameLines = null;
  // 不调 onEnter：那会顺手预热 1号（起TUI --看 要 20 秒），跟这条用例无关
  app.总览 = require("../tui/读巡检单").读总览();
  app.选中 = 0;
  app.提示 = "";
  app.render();

  const 序 = app.总览.明细.findIndex((x) => x.编号 === 6);
  assert.ok(序 >= 0, "样例清单里没有第 6 项");
  app.选中 = 序;

  app.分发按键("R");
  assert.match(app.提示, /正在重跑：交接跟进表商品退回核对/, `按 R 后没立刻提示：${app.提示}`);
  assert.ok(app.重跑中, "没有重跑中的状态标记（连按会叠加）");

  const 结果 = await new Promise((解决) => {
    let 定时器 = null;
    const 停 = (值) => {
      if (定时器) clearTimeout(定时器);
      定时器 = null;
      解决(值);
    };
    const 看 = setInterval(() => {
      if (!app.重跑中) {
        clearInterval(看);
        停(app.提示);
      }
    }, 100);
    定时器 = setTimeout(() => {
      clearInterval(看);
      停(app.提示);
    }, 60000);
  });
  // 格式：已重跑 <项名>：<待处理数> 条（HH:MM:SS）＋数据文件时间（让人看得出读的是哪份数据）
  assert.match(结果, /^已重跑 交接跟进表商品退回核对：\d+ 条（\d{2}:\d{2}:\d{2}(，数据 \d{2}-\d{2} \d{2}:\d{2}:\d{2})?）$/, `结果行不对：${结果}`);
});

test("#900 键位说明行必须写上 R（老板要知道按哪个键）", () => {
  const TUI = require("../tui/总巡检TUI");
  const 页 = TUI.造清单页();
  assert.match(String(页.footer()), /R 重跑这一项/);
});
