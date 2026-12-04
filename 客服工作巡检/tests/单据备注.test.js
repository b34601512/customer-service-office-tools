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

function 造应用(记事本写) {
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
    单号列: "单号",
    记事本写,
  });
  return { app, 页 };
}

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

test("#902(b) 记事本抬头只丢 # 说明行，正文原样（中文/空行都保留）", () => {
  const 全文 = 单据备注.提示抬头("交接表", 6, "ORDER-A") + "第一行\n\n第三行  ？\n";
  assert.equal(单据备注.去抬头(全文), "第一行\n\n第三行  ？");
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
  const { app, 页 } = 造应用((选项) => {
    // 假记事本：模拟老板写完关窗
    assert.equal(选项.单号, "ORDER-B");
    选项.完成("老板在记事本里写的中文备注\n第二行", 0, null);
    return null;
  });
  app.选中 = 1;
  页.handleKey("n", app);
  assert.equal(app.明细提示.startsWith("备注已存"), true, `n 写完提示不对：${app.明细提示}`);

  const 条 = 单据备注.取(6, "ORDER-B");
  assert.ok(条, "n 写的备注没落盘");
  assert.match(条.文本, /中文备注/);
  assert.equal(条.对话[0].谁, "老板");

  // 再按 v 应该直接看到这条
  页.handleKey("v", app);
  assert.ok(app.单据看, "刚写完的备注 v 不到");
  assert.match(去色(页.render(app).join("\n")), /老板在记事本里写的中文备注/);
});

test("#902(b) 明细页按 n：空正文＝删掉这条，不留下空备注", () => {
  const { app, 页 } = 造应用((选项) => {
    选项.完成("   ", 0, null);
    return null;
  });
  app.选中 = 0;
  页.handleKey("n", app);
  assert.equal(单据备注.取(6, "ORDER-A"), null, "空正文没删掉备注");
  assert.match(String(app.明细提示), /已清空/);
});

test("#902(b) 明细页按 n：没有单号的行不许写（防一条备注串到所有空行）", () => {
  const { app, 页 } = 造应用(() => {
    throw new Error("没有单号却弹了记事本");
  });
  const 原 = 假详情.行们;
  假详情.行们 = [["2340", "天猫2店", "", "确认货物是否退回"]];
  try {
    app.选中 = 0;
    页.handleKey("n", app);
    assert.match(String(app.明细提示), /没有单号/);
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

test("#902(b) 没开单据备注的项按 n/v：给一句实话，不许静默无反应", () => {
  const app = { 选中: 0, columns: 120, contentHeight: 24, requestRender() {} };
  const 页 = 造明细页({ 标题: "补差表", 取数据: () => 假详情 });
  页.handleKey("n", app);
  assert.match(String(app.明细提示), /没有单号列/);
});

test.after(() => {
  fs.rmSync(临时根, { recursive: true, force: true });
});
