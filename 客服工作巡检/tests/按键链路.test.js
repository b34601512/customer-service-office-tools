// 真按键链路测试：用 mock 输出流把 TUI 跑起来，喂真实字节（↑↓、回车、r、q），
// 断言「按键真的被处理了」——不是只调 render 看看有没有字。
//
// 为什么必须有这个测试：2026-12-01 现场踩过——页面把 handleKey 写成了 onKey（框架根本不调），
// 参数顺序也写反成 (app, 键)，结果界面能显示、按键全无反应，老板实测「完全无法使用」。
const test = require("node:test");
const assert = require("node:assert");
const { EventEmitter } = require("node:events");

const 共享 = "D:/硅基公司/共享/工具/tui";
const { TUI应用 } = require(`${共享}/tuiApp.js`);
const 总看板 = require("../tui/总巡检TUI");

function 造假终端({ columns = 140, rows = 45 } = {}) {
  const out = new EventEmitter();
  out.columns = columns;
  out.rows = rows;
  out.帧 = [];
  out.write = (s) => out.帧.push(s);
  return out;
}

const 等一帧 = () => new Promise((r) => setImmediate(r));

function 起应用() {
  const out = 造假终端();
  const app = new TUI应用({
    title: "客服工作巡检·总看板",
    pages: [总看板.造清单页()],
    output: out,
    statusBarProvider: () => ["x"],
    footerProvider: () => "y",
  });
  // 不调 start()（会改真实 stdin 的 raw 模式）；手工走它做的同一套初始化
  app.running = true;
  app.lastFrameLines = null;
  app.page.onEnter(app);
  app.render();
  return { app, out };
}

test("清单页有 handleKey（框架只认这个名字，写成 onKey 就是死键）", () => {
  const 页 = 总看板.造清单页();
  assert.equal(typeof 页.handleKey, "function", "handleKey 必须存在");
  assert.equal(页.onKey, undefined, "别留 onKey，框架不调它");
});

test("↑↓ 真的改选中项（参数顺序：第一个是按键、第二个才是 app）", async () => {
  const { app } = 起应用();
  const 起始 = app.选中;
  app.分发按键("down");
  assert.equal(app.选中, (起始 + 1) % app.总览.明细.length, "down 没生效");
  app.分发按键("up");
  assert.equal(app.选中, 起始, "up 没回到原位");
  await 等一帧();
});

test("回车在「无界面」项上给提示，不报错也不乱开窗", () => {
  const { app } = 起应用();
  const 无界面序号 = app.总览.明细.findIndex((x) => !总看板.项到界面?.[x.编号] && !require("../tui/界面清单").取界面(x.编号));
  assert.ok(无界面序号 >= 0, "样例清单里应该至少有一项没有界面");
  app.选中 = 无界面序号;
  app.分发按键("enter");
  assert.match(String(app.提示), /没有独立/, `提示不对：${app.提示}`);
});

test("回车在有界面项上走的是起窗路径（拦住/已在跑都算有反应）", () => {
  const { app } = 起应用();
  const 有界面序号 = app.总览.明细.findIndex((x) => require("../tui/界面清单").取界面(x.编号));
  assert.ok(有界面序号 >= 0, "样例清单里应该有可开界面的项");
  app.选中 = 有界面序号;
  app.分发按键("enter");
  assert.ok(String(app.提示).length > 0, "回车后没有任何提示＝跳转链路没接上");
});

test("r 重读清单后选中项仍合法", async () => {
  const { app } = 起应用();
  app.选中 = 999;
  app.分发按键("r");
  assert.ok(app.选中 < app.总览.明细.length, `选中越界：${app.选中}/${app.总览.明细.length}`);
  await 等一帧();
});

test("真实字节：方向键转义序列与回车能穿透到页面（不是只调函数）", async () => {
  const { app } = 起应用();
  const 起始 = app.选中;
  const 下 = String.fromCharCode(27) + "[B";
  app.消费输入(Buffer.from(下, "latin1"));
  await 等一帧();
  assert.equal(app.选中, (起始 + 1) % app.总览.明细.length, "↓ 的转义序列没被认出来");
  app.消费输入(Buffer.from(String.fromCharCode(13), "latin1"));
  await 等一帧();
  assert.ok(String(app.提示).length > 0, "回车字节没触发动作");
});

test("渲染出的帧里带得出清单内容（不是空屏）", () => {
  const { out } = 起应用();
  const 全文 = out.帧.join("");
  assert.match(全文, /跑完/, "帧里没有进度行");
  assert.match(全文, /巡检员/, "帧里没有负责人分块");
  assert.match(全文, /›/, "帧里没有跳转标记");
  assert.match(全文, /┌/, "帧里没有网格线");
});
