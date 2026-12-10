// issue #902(b)：按订单写备注（像 issue 一样有状态、有往来）。
// 这几条盯的是「老板写了，明细页看得见、木婉清读得到」——不是只把字存进某个 json。
// 跑：node --test 客服工作巡检/tests/单据备注.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// 必须在 require 之前指临时目录：单据备注 的 记录目录 是模块加载时读的
const 临时根 = fs.mkdtempSync(path.join(os.tmpdir(), "单据备注-test-"));
process.env.XUNJIAN_RECORDS = 临时根;

const 单据备注 = require("../tui/单据备注");
const { 造明细页 } = require("../tui/明细TUI");

const 去色 = (文本) => String(文本).replace(/\x1b\[[0-9;]*m/g, "");

const 假详情 = {
  编号: 6,
  标题: "交接跟进表商品退回核对",
  文件: "售后问题待跟进-未完结-2026-12-04T01-49-13-070Z.json",
  时间: new Date("2026-12-04T01:49:13.000Z"),
  列头: [
    { 文: "行号", 宽: 6 },
    { 文: "店铺", 宽: 12 },
    { 文: "单号", 宽: 22 },
    { 文: "问题描述", 宽: 20 },
  ],
  行们: [
    ["2340", "天猫2店", "ORDER-A", "确认货物是否退回"],
    ["2344", "京东1店", "ORDER-B", "确认货物是否退回"],
  ],
  说明: "",
  来源注: "",
};

function 造应用() {
  const app = {
    选中: 0,
    提示: "",
    columns: 130,
    contentHeight: 30,
    画了: 0,
    requestRender() {
      this.画了 += 1;
    },
  };
  const 页 = 造明细页({
    标题: 假详情.标题,
    取数据: () => 假详情,
  });
  return { app, 页 };
}

/** 逐字敲进写备注弹窗（#911：弹窗内直接编辑，不再起外部编辑器） */
function 敲(app, 页, 文本) {
  for (const 字 of 文本) 页.handleKey(字, app);
}

test("#906 单号列按候选名识别：订单号/平台订单号/订单编号/订单ID 都认，大小写空格全角括号容错", () => {
  const 头 = (文们) => 文们.map((文) => ({ 文, 宽: 10 }));
  assert.equal(单据备注.找单号列(头(["行号", "单号", "店铺"])), 1);
  assert.equal(单据备注.找单号列(头(["行号", "订单号", "店铺"])), 1);
  assert.equal(单据备注.找单号列(头(["行号", "平台订单号", "店铺"])), 1);
  assert.equal(单据备注.找单号列(头(["行号", "订单编号", "店铺"])), 1);
  assert.equal(单据备注.找单号列(头(["行号", " 订单 ID ", "店铺"])), 1);
  assert.equal(单据备注.找单号列(头(["行号", "订单id", "店铺"])), 1);
  // 列名带的注释（全角/半角括号）不影响识别
  assert.equal(单据备注.找单号列(头(["行号", "订单号（平台）", "店铺"])), 1);
  assert.equal(单据备注.找单号列(头(["行号", "平台订单号(ERP)", "店铺"])), 1);
  // 候选顺序即优先级：同一页既有「订单号」又有「单号」时取「单号」
  assert.equal(单据备注.找单号列(头(["订单号", "单号"])), 1);
  // #923：3 号删 S 单列后只剩「平台单号」也要认；但它排最后——同页有别的候选时不抢（如「订单号」优先）
  assert.equal(单据备注.找单号列(头(["平台", "店铺", "平台单号", "漏处理"])), 2);
  assert.equal(单据备注.找单号列(头(["平台单号", "订单号"])), 1);
  // 改单表的「新单号/旧单号」不是这一行的订单号，不能被认成单号列
  assert.equal(单据备注.找单号列(头(["行号", "新单号", "平台订单号"])), 2);
  assert.equal(单据备注.找单号列(头(["行号", "旧单号", "新单号"])), -1);
  assert.equal(单据备注.找单号列([]), -1);
  assert.equal(单据备注.找单号列(null), -1);
});

test("#906 改单表认「平台订单号」、补差表认「订单号」：备注键跟着识别到的列走", () => {
  const 例们 = [
    {
      编号: 5,
      标题: "改单表",
      列头: [
        { 文: "行号", 宽: 6 },
        { 文: "平台订单号", 宽: 22 },
        { 文: "店铺", 宽: 20 },
        { 文: "改单原因", 宽: 36 },
        { 文: "新单号", 宽: 26 },
      ],
      行们: [["808", "6920240155992862413", "抖音DEDAKJ官方旗舰店", "线上多包裹改不了，线下打单", "SF5160294282707"]],
      单号: "6920240155992862413",
    },
    {
      编号: 4,
      标题: "补差表",
      列头: [
        { 文: "行号", 宽: 6 },
        { 文: "订单号", 宽: 22 },
        { 文: "店铺", 宽: 12 },
        { 文: "金额", 宽: 8 },
      ],
      行们: [["9", "1234567890", "天猫2店", "9.9"]],
      单号: "1234567890",
    },
  ];
  for (const 例 of 例们) {
    const 数 = { 编号: 例.编号, 标题: 例.标题, 列头: 例.列头, 行们: 例.行们, 说明: "" };
    const app = { 选中: 0, columns: 130, contentHeight: 30, requestRender() {} };
    const 页 = 造明细页({
      标题: 例.标题,
      取数据: () => 数,
    });
    页.handleKey("n", app);
    assert.ok(app.单据写, `${例.标题} 按 n 没打开写弹窗`);
    assert.equal(app.单据写.名, 例.单号, `${例.标题} 没认出单号列`);
    for (const 字 of `#906 自检 ${例.标题}`) 页.handleKey(字, app);
    页.handleKey("ctrl-s", app);
    assert.ok(单据备注.取(例.编号, 例.单号), `${例.标题} 的备注没按识别到的单号落盘`);
  }
  // 改单表不能用「新单号」当备注键（那是补发的快递号，不是这一行的平台订单号）
  assert.equal(单据备注.取(5, "SF5160294282707"), null);
});

test("中文输入法不切英文：明细页 F2 写备注、F3 看往来，和 n/v 等价", () => {
  const { app, 页 } = 造应用();
  app.选中 = 0;
  页.handleKey("f2", app);
  assert.ok(app.单据写, "F2 没打开写弹窗");
  敲(app, 页, "F2 写的中文备注");
  页.handleKey("ctrl-s", app);
  assert.ok(单据备注.取(6, "ORDER-A"), "F2 写完没落盘");
  app.选中 = 0;
  页.handleKey("f3", app);
  assert.ok(app.单据看, "F3 没打开往来面板");
  assert.equal(app.单据看.单号, "ORDER-A");
});

test("#902(b) 键是「项编号+单号」，不会把不同项的同号单串到一起", () => {
  assert.equal(单据备注.键(6, "ORDER-A"), "6|ORDER-A");
  assert.deepEqual(单据备注.拆键("6|ORDER-A"), { 编号: 6, 单号: "ORDER-A" });
  assert.throws(() => 单据备注.键(6, "  "), /没有单号/);
});

test("#902(b) 设/取/追加对话：迷你 issue 的状态会跟着往来变", () => {
  const 日 = "1999-01-01";
  单据备注.设(6, "ORDER-A", "这单退回了没？", 日);
  let 条 = 单据备注.取(6, "ORDER-A", 日);
  assert.equal(条.状态, "开");
  assert.equal(条.文本, "这单退回了没？");
  assert.equal(条.对话[0].谁, "老板");

  const 回 = 单据备注.追加对话(6, "ORDER-A", "木婉清", "已问仓库，等回复", 日);
  assert.equal(回.状态, "已答");
  assert.equal(回.对话.length, 2);
  assert.equal(回.对话[1].谁, "木婉清");

  const 关 = 单据备注.改状态(6, "ORDER-A", "已关", 日);
  assert.equal(关.状态, "已关");
  // 已关的再写一句就重新打开（老板又追问了）
  单据备注.设(6, "ORDER-A", "又说一句", 日);
  assert.equal(单据备注.取(6, "ORDER-A", 日).状态, "开");

  // 空文本＝删这条
  单据备注.设(6, "ORDER-A", "   ", 日);
  assert.equal(单据备注.取(6, "ORDER-A", 日), null);
});

test("#902(b) 明细页按 v：弹面板显示状态、我写的、往来", () => {
  const 日 = 单据备注.今天();
  单据备注.设(6, "ORDER-A", "这单退回了没？", 日);
  单据备注.追加对话(6, "ORDER-A", "木婉清", "已问仓库，等回复", 日);

  const { app, 页 } = 造应用();
  app.选中 = 0;
  assert.equal(页.handleKey("v", app), true, "v 没被明细页接住");
  assert.ok(app.单据看, "v 没打开单据备注面板");
  assert.equal(app.单据看.单号, "ORDER-A");

  const 全 = 去色(页.render(app).join("\n"));
  assert.match(全, /单据备注 · ORDER-A/);
  assert.match(全, /状态 已答/);
  assert.match(全, /这单退回了没？/);
  assert.match(全, /木婉清 .*：已问仓库，等回复/);
  assert.match(全, /✎ 有备注/);
});

test("#902(b) 明细页按 v：这单没备注要说清楚，不弹空面板", () => {
  const { app, 页 } = 造应用();
  app.选中 = 1; // ORDER-B 还没备注
  页.handleKey("v", app);
  assert.equal(app.单据看, null, "没备注却弹了面板");
  assert.match(String(app.明细提示), /还没有备注/);
});

test("#902(b) 明细页按 n：写完立刻能 v 到（存的是这一行的单号）", () => {
  const { app, 页 } = 造应用();
  app.选中 = 1;
  页.handleKey("n", app);
  assert.ok(app.单据写, "n 没打开内联写弹窗");
  敲(app, 页, "老板写的中文备注");
  页.handleKey("ctrl-s", app);
  assert.equal(app.单据写, null, "Ctrl+S 后弹窗没关");
  assert.equal(app.明细提示.startsWith("备注已存"), true, `n 写完提示不对：${app.明细提示}`);

  const 条 = 单据备注.取(6, "ORDER-B");
  assert.ok(条, "n 写的备注没落盘");
  assert.match(条.文本, /中文备注/);
  assert.equal(条.对话[0].谁, "老板");

  // 再按 v 应该直接看到这条
  页.handleKey("v", app);
  assert.ok(app.单据看, "刚写完的备注 v 不到");
  assert.match(去色(页.render(app).join("\n")), /老板写的中文备注/);
});

test("#902(b) 明细页按 n：空正文＝删掉这条，不留下空备注", () => {
  const 日 = 单据备注.今天();
  单据备注.设(6, "ORDER-A", "旧备注", 日);
  const { app, 页 } = 造应用();
  app.选中 = 0;
  页.handleKey("n", app);
  // 弹窗带着原文打开：全删空再 Ctrl+S ＝ 删掉这条
  assert.equal(app.单据写.缓冲, "旧备注");
  for (let i = 0; i < 3; i += 1) 页.handleKey("backspace", app);
  页.handleKey("ctrl-s", app);
  assert.equal(单据备注.取(6, "ORDER-A"), null, "空正文没删掉备注");
  assert.match(String(app.明细提示), /已清空/);
});

test("#902(b) 明细页按 n：没有单号的行不许写（防一条备注串到所有空行）", () => {
  const { app, 页 } = 造应用();
  const 原 = 假详情.行们;
  假详情.行们 = [["2340", "天猫2店", "", "确认货物是否退回"]];
  try {
    app.选中 = 0;
    页.handleKey("n", app);
    assert.match(String(app.明细提示), /没有单号/);
    assert.equal(app.单据写, null, "没有单号却打开了写备注弹窗");
    assert.equal(app.单据看, null);
  } finally {
    假详情.行们 = 原;
  }
});

test("#902(b) 面板打开时 ↑↓ 翻往来，不再动表格选中行", () => {
  // 造一段长往来（> 面板最多 9 行），不滚就看不完
  const 日 = 单据备注.今天();
  单据备注.设(6, "ORDER-A", "长往来", 日);
  for (let i = 0; i < 12; i += 1) 单据备注.追加对话(6, "ORDER-A", i % 2 ? "老板" : "木婉清", `第 ${i + 1} 句往来`, 日);

  const { app, 页 } = 造应用();
  app.选中 = 0;
  页.handleKey("v", app);
  assert.ok(app.单据看, "v 没开面板");
  const 行号 = app.选中;
  for (let i = 0; i < 3; i += 1) 页.handleKey("down", app);
  assert.equal(app.选中, 行号, "面板打开时 ↓ 还在动表格行");
  assert.ok(app.单据看.滚 > 0, "↓ 没滚动面板");
  页.handleKey("v", app);
  assert.equal(app.单据看, null, "v 没收起面板");
});

test("#906 没找到任何候选列：红字写清实际有哪些列，不许只说「没有单号列」", () => {
  const 无数 = {
    编号: 4,
    标题: "补差表",
    列头: [
      { 文: "行号", 宽: 6 },
      { 文: "店铺", 宽: 12 },
      { 文: "金额", 宽: 8 },
    ],
    行们: [["1", "天猫2店", "9.9"]],
    说明: "",
  };
  const app = { 选中: 0, columns: 120, contentHeight: 24, requestRender() {} };
  const 页 = 造明细页({ 标题: 无数.标题, 取数据: () => 无数 });
  页.handleKey("n", app);
  const 提示 = String(app.明细提示);
  assert.match(提示, /没有单号列/);
  assert.match(提示, /实际列：行号、店铺、金额/);
  assert.doesNotMatch(提示, /undefined/);
});

test.after(() => {
  fs.rmSync(临时根, { recursive: true, force: true });
});

test("#915 明细页：有单据备注的行，单号前带 ✎；没备注的不带", () => {
  const 日 = 单据备注.今天();
  单据备注.设(6, "ORDER-A", "客服已安排回访", 日);
  单据备注.设(6, "ORDER-B", "", 日); // 前面的用例可能写过 B，这里清掉，专测「无备注不带 ✎」
  const { app, 页 } = 造应用();
  const 帧 = 去色(页.render(app).join("\n"));
  assert.match(帧, /✎ ORDER-A/);
  assert.doesNotMatch(帧, /✎ ORDER-B/);
});
