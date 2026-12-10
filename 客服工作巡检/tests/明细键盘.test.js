// issue #902(c)：详情页上下键没反应。
// 根因：详情页按键改 app.详情滚动，渲染却读 app.选中（清单选中项）——两个变量，永远看不到变化。
// 这条测试直接喂真实按键（不是只调 render），断言选中行真的变了、反色行跟着变、到顶到底不越界。
// 跑：node --test 客服工作巡检/tests/明细键盘.test.js
const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const { EventEmitter } = require("node:events");

const 共享 = "D:/硅基公司/共享/工具/tui";
const { TUI应用 } = require(path.join(共享, "tuiApp.js"));
const TUI = require("../tui/总巡检TUI");
const 读巡检单 = require("../tui/读巡检单");
const 项详情 = require("../tui/项详情");

const 去色 = (文本) => String(文本).replace(/\x1b\[[0-9;]*m/g, "");

function 起应用() {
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
  // 不走 onEnter：它会预热 1号（起TUI --看 要 20 秒），跟按键无关
  app.总览 = 读巡检单.读总览();
  app.选中 = 0;
  app.提示 = "";
  app.render();
  return app;
}

/** 反色那一行（选中行）去掉颜色后的纯文本 */
function 反色行(app) {
  const 帧 = app.构建帧();
  for (const 行 of 帧) {
    if (String(行).includes("\x1b[7m")) {
      const 净 = 去色(行);
      if (/[│]/.test(净)) return 净;
    }
  }
  return "";
}

// 抽样项说明：原以编号 6（交接跟进表）为有数据详情页样本；2026-12-10 老板令删 3/4/5/6 镜像详情页后
//   改以 17 号天猫申诉为样本；同日删17棒后总看板首页回车也不再进任何订单级详情页（17 给金山提示，
//   由 删17详情页.test.js 钉死）。本套测的是明细页通用键盘（#902(c) ↑↓/翻页/Esc/r，独立明细窗仍在用），
//   故下面直把 17 号详情数据注入 app.详情（字段与总巡检TUI.进详情 同一套），不再伪装成「回车进详情」。
function 进第17项(app) {
  const 序 = app.总览.明细.findIndex((x) => x.编号 === 17);
  assert.ok(序 >= 0, "样例清单里没有第 17 项");
  app.详情 = 项详情.取详情(17);
  app.详情未完结 = null;
  app.详情全表 = false;
  app.清单选中 = 序;
  app.选中 = 0;
  app.详情滚动 = 0;
  app.单据看 = null;
  app.单据写 = null;
  app.提示 = "";
  assert.ok(app.详情, "直入17号详情数据失败");
  assert.ok(app.详情.行们 && app.详情.行们.length > 1, "17 号详情没有多行数据，键盘回归样本失效（今日复查报告不在？）");
  return 序;
}

test("#902(c) 详情页 ↓ 真的改选中行（不是只改了个没人读的变量）", () => {
  const app = 起应用();
  const 序 = 进第17项(app);
  assert.equal(app.选中, 0, "进详情后行号应从第一行开始");

  const 第一行 = app.详情.行们[0][2];
  const 第二行 = app.详情.行们[1][2];
  app.分发按键("down");
  assert.equal(app.选中, 1, "↓ 之后选中行没变成第 2 行");

  const 选中文本 = 反色行(app);
  assert.ok(选中文本.includes(第二行), `反色行不是第二行：${选中文本}`);
  assert.ok(!选中文本.includes(第一行), `反色行还停在第一行：${选中文本}`);

  app.分发按键("up");
  assert.equal(app.选中, 0, "↑ 没回到第一行");
  assert.ok(反色行(app).includes(第一行), "↑ 之后反色行没回到第一行");
  assert.equal(序, app.清单选中, "清单原来的选中项没记住，返回时会跳走");
});

test("#902(c) 到顶到底不越界、不崩", () => {
  const app = 起应用();
  进第17项(app);
  app.分发按键("up");
  assert.equal(app.选中, 0, "第一行再按 ↑ 越界了");

  for (let i = 0; i < 40; i += 1) app.分发按键("down");
  assert.equal(app.选中, app.详情.行们.length - 1, "到底后选中行越界了");
  app.分发按键("down");
  assert.equal(app.选中, app.详情.行们.length - 1, "最后一行再按 ↓ 越界了");
});

test("#902(c) PgUp/PgDn 翻页：一次走多行，也夹在范围内", () => {
  const app = 起应用();
  进第17项(app);
  app.分发按键("pagedown");
  assert.ok(app.选中 > 1, `PgDn 没翻页：选中=${app.选中}`);
  const 翻页后 = app.选中;
  app.分发按键("pageup");
  assert.ok(app.选中 < 翻页后, "PgUp 没往回翻");
  for (let i = 0; i < 10; i += 1) app.分发按键("pagedown");
  assert.equal(app.选中, app.详情.行们.length - 1, "PgDn 越界了");
});

test("#902(c) 真实字节 ↑↓ 也能穿透（不是只调函数）", async () => {
  const app = 起应用();
  进第17项(app);
  app.消费输入(Buffer.from(`${String.fromCharCode(27)}[B`, "latin1"));
  await new Promise((r) => setImmediate(r));
  assert.equal(app.选中, 1, "↓ 的转义序列在详情页没被认出来");
  app.消费输入(Buffer.from(`${String.fromCharCode(27)}[A`, "latin1"));
  await new Promise((r) => setImmediate(r));
  assert.equal(app.选中, 0, "↑ 的转义序列在详情页没被认出来");
});

test("#902(c) Esc 回清单：选中项回到进详情前那一项，不留脏状态", () => {
  const app = 起应用();
  const 序 = 进第17项(app);
  for (let i = 0; i < 3; i += 1) app.分发按键("down");
  app.分发按键("escape");
  assert.equal(app.详情, null, "Esc 没退出详情页");
  assert.equal(app.选中, 序, `回清单后选中项跑了：${app.选中} != ${序}`);
  assert.equal(app.清单选中, undefined, "清单选中号没清掉");
});

test("#902(c) 详情页按 r：重读这一项今天的数据，行号回第一行", () => {
  const app = 起应用();
  进第17项(app);
  app.分发按键("down");
  assert.equal(app.选中, 1);
  app.分发按键("r");
  assert.equal(app.选中, 0, "r 重读后行号没回到第一行");
  assert.ok(app.详情, "r 把详情页关掉了");
  assert.match(String(app.明细提示 || ""), /已重读/);
});
