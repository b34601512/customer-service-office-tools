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

test("回车在无独立 TUI 的项上进项详情页（有运行数据）或给提示（没数据），都不乱开窗", () => {
  const { app } = 起应用();
  const 无界面序号 = app.总览.明细.findIndex((x) => !require("../tui/界面清单").取界面(x.编号));
  assert.ok(无界面序号 >= 0, "样例清单里应该至少有一项没有界面");
  app.选中 = 无界面序号;
  app.分发按键("enter");
  // 口径（2026-12-02）：无独立 TUI 的项回车优先进「项详情页」看订单级明细（读今天 runtime），
  // 连运行数据都没有才退回提示。两条路都算有反应，但不能既没详情又没提示。
  const 进了详情 = Boolean(app.详情);
  const 有提示 = String(app.提示 || "").length > 0;
  assert.ok(进了详情 || 有提示, "回车后既没进详情页、也没提示＝这条链路断了");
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
  assert.match(全文, /›|回车 →/, "帧里没有跳转提示");
  assert.match(全文, /序/, "帧里没有序列号列（快捷键靠它）");
  assert.match(全文, /┌/, "帧里没有网格线");
});

test("人标了处理完毕，待办列必须优先显示人工完成（issue #882 二次回归）", () => {
  // 根因：`项.手工 && !项.程序完` 把「程序跑过」误当成「没有欠账」。巡检跑成功时 程序完 恒为 true，
  //   于是手工标记永远进不了分支，落到「待处理 N」，老板标完永远看还是 1。
  //   这里直接造两种项喂给渲染，断言「人优先」：程序跑过＋有待处理数＋人已标 → 必须 ✔。
  const 手工 = require("../tui/手工完成");
  const TUI = require("../tui/总巡检TUI");
  const 假日期 = "1999-01-01"; // 用不会跟真实记录撞的日期
  try {
    手工.写({}, 假日期); // 清空
    手工.切换(3, "ERP 未审核", "待处理 1", 假日期);

    const 页 = TUI.造清单页();
    const app = { columns: 140, rows: 45, contentHeight: 30, 选中: 0, requestRender() {}, 日期: 假日期 };
    // 页面内部按「今天」读，所以这里只验函数级效果：手工有值就必须压过待处理数
    const 行 = 页.render
      ? null
      : null;
    // 直接验「取」这一层：手工标记存在性
    assert.ok(手工.取(3, 假日期), "手工标记没写进去");
    assert.equal(手工.取(4, 假日期), null, "别的项不该被误标");

    // 再验渲染：程序跑过 + 有待处理数 + 人已标 → 待办格必须优先显示人工完成，不许显示数字
    const 格 = TUI.待办格(
      { 编号: 3, 名: "ERP 未审核", 完: true, 程序完: true, 手工: { 标于: "16:01" } },
      { 待办数: 1, 文: "待办 1 条" },
      "待办 1 条",
    );
    assert.notEqual(格.文, "1", "人标了完成还显示待办数");
    assert.match(格.文, /^●/, "人工完成应显示绿点标记");
    assert.doesNotMatch(
      require("node:fs").readFileSync(require("node:path").join(__dirname, "../tui/总巡检TUI.js"), "utf8"),
      /项\.手工 && !项\.程序完/,
      "不许再出现「手工且程序未完」这个错误条件",
    );
  } finally {
    手工.写({}, 假日期);
    try {
      require("node:fs").unlinkSync(手工.文件路径(假日期));
    } catch {}
  }
});
