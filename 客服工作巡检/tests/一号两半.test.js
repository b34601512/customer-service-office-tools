// W51（2026-12-05）：第 15 项「客服超时督办」是 TUI＋后台督办两半。
// 状态行/明细页必须分开说两半；程序跑完仍然两半都在才算，不因这次改动放宽。
const test = require("node:test");
const assert = require("node:assert");

const 进度 = require("../tui/进度");
const TUI = require("../tui/总巡检TUI");
const 读巡检单 = require("../tui/读巡检单");
const { 状态符, 状态色 } = require("../tui/颜色");

const 段 = (特征, 在, pid, 动作 = "", 待办 = "") => ({
  特征,
  名: 特征.includes("startControlCenter") ? "TUI" : "后台督办",
  在,
  pid: pid ? [pid] : [],
  动作,
  待办,
});

test("W51 只有 TUI：状态行两半分开显示，后台督办点出要人按", () => {
  const 得 = 进度.拼一号状态([
    段("startControlCenter.js", true, 11692),
    段("src/main.js run", false, 0, "到 1 号 窗口「1 总览」按「后台启动」", "去按后台启动"),
  ]);
  assert.equal(得.分子, 1);
  assert.equal(得.分母, 2);
  assert.equal(得.文, "1/2");
  assert.match(得.说明, /TUI：在跑（pid 11692）/);
  assert.match(得.说明, /后台督办：没在跑（到 1 号 窗口「1 总览」按「后台启动」）/);
  assert.equal(得.人做, "去按后台启动");
});

test("W51 两半都在：状态行两半都写「在跑」，不挂人工待办", () => {
  const 得 = 进度.拼一号状态([
    段("startControlCenter.js", true, 11692),
    段("src/main.js run", true, 23456),
  ]);
  assert.equal(得.文, "2/2");
  assert.match(得.说明, /TUI：在跑（pid 11692）/);
  assert.match(得.说明, /后台督办：在跑（pid 23456）/);
  assert.equal(得.人做, "");
});

test("W51 15 项半跑：程序跑完仍是未完成，客服主管待办写「去按后台启动」", () => {
  const 半 = {
    分子: 1,
    分母: 2,
    文: "1/2",
    说明: "TUI：在跑（pid 11692）｜后台督办：没在跑（到 1 号 窗口「1 总览」按「后台启动」）",
    人做: "去按后台启动",
  };
  // 旧记录里就算 15 号打过勾，进度说只起一半也不许显示程序跑完
  const 态 = TUI.状态格(
    { 编号: 15, 名: "客服超时督办（TUI＋后台）", 完: true, 程序完: true },
    半,
  );
  assert.equal(态.文, 状态符.未做);
  assert.equal(态.色, 状态色.未做);

  const 待 = TUI.待办格({ 编号: 15, 完: true, 程序完: true }, 半, "1/2");
  assert.equal(待.文, "去按后台启动");
  assert.notEqual(待.文, 状态符.完成);
});

test("W51 15 项两半都在：程序跑完照旧认勾，不因新判据放宽", () => {
  const 全 = { 分子: 2, 分母: 2, 文: "2/2", 说明: "TUI：在跑｜后台督办：在跑", 人做: "" };
  // 没勾就不许因为进程都在自动变绿（判据没放宽）
  assert.equal(TUI.状态格({ 编号: 15, 完: false }, 全).文, 状态符.未做);
  // 勾了且两半都在才显示完成
  assert.equal(TUI.状态格({ 编号: 15, 完: true }, 全).文, 状态符.完成);
  // #912/#913：两半都在、没有人的活 → 客服主管待办画灰 0，不画绿 ●
  assert.equal(TUI.待办格({ 编号: 15, 完: true, 程序完: true }, 全, "2/2").文, "0");
});

test("W51 总看板真帧：15 项半跑时底部状态行有两半，程序跑完不是 ●", () => {
  进度.记一项缓存(15, {
    分子: 1,
    分母: 2,
    文: "1/2",
    说明: "TUI：在跑（pid 11692）｜后台督办：没在跑（到 1 号 窗口「1 总览」按「后台启动」）",
    人做: "去按后台启动",
  });
  try {
    const app = {
      columns: 160,
      rows: 60,
      contentHeight: 46,
      选中: 0,
      提示: "",
      相位: 0,
      总览: 读巡检单.读总览(),
      requestRender() {},
    };
    const 帧 = TUI.造清单页()
      .render(app)
      .join("\n")
      .replace(/\x1b\[[0-9;]*m/g, "");
    assert.match(帧, /TUI：在跑（pid 11692）｜后台督办：没在跑/);
    assert.match(帧, /去按后台启动/);
    const 行15 = 帧.split(/\r?\n/).find((x) => x.includes("客服超时督办"));
    assert.ok(行15, "帧里没有 15 项");
    // 程序跑完列不该是 ●（两半只起一半）
    assert.doesNotMatch(行15, new RegExp(状态符.完成));
  } finally {
    进度.记一项缓存(15, null);
  }
});
