// #912（黎路遥 2026-12-05）：「为什么一起动 j 就亮绿灯」
// 根因两条：
//   1) 发票进度拿旧平台清单算「需人工 0」→ 一按 j 重新渲染就冒绿 ●；
//   2) 「客服主管待办」列把「没有人的活」画成绿 ●，跟「程序跑完」列混了。
// 锁死：今天没跑同步 → 返 null 画「—」；需人工 0 → 这一列画灰 0（#913 老板问「为什么是-」后改），绿 ● 只留给程序跑完列。
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const 进度 = require("../tui/进度");
const TUI = require("../tui/总巡检TUI");
const { 状态符, 状态色 } = require("../tui/颜色");

test("#912 今天没跑发票同步：进度不拿旧数据报平安，返「—」并说清没跑", () => {
  const 空目录 = fs.mkdtempSync(path.join(os.tmpdir(), "issue912-"));
  try {
    const 得 = 进度.进度_发票({ 留档目录: 空目录, 日期: "19990101" });
    assert.equal(得.文, "—");
    assert.equal(得.需人工数, null);
    assert.equal(得.待办数, null);
    assert.match(得.说明, /还没跑发票只读同步/);
    assert.match(得.说明, /同步留档-19990101\.jsonl 不存在/);
  } finally {
    fs.rmSync(空目录, { recursive: true, force: true });
  }
});

test("#912/#913 需人工 0：客服主管待办列画绿色字体 0（看得见），不再画绿 ● 也不再画看不懂的「—」", () => {
  const 项 = { 编号: 12, 名: "发票自动化", 完: true, 程序完: true };
  const 得 = TUI.待办格(项, { 需人工数: 0, 待办数: 3, 文: "待办 3 条" }, "待办 3 条");
  assert.equal(得.文, "0");
  assert.equal(得.色, 状态色.完成);
  assert.notEqual(得.文, 状态符.完成);
});

test("#912 需人工 >0：仍显示黄色数字（人的活不能被抹掉）", () => {
  const 项 = { 编号: 12, 名: "发票自动化", 完: true };
  const 得 = TUI.待办格(项, { 需人工数: 2, 待办数: 5, 文: "待办 5 条" }, "待办 5 条");
  assert.equal(得.文, "2");
  assert.equal(得.色, 状态色.待办);
});

test("#912 需人工数 null（今天没跑/数据没读到）：画「—」，绝不回落成绿 ●", () => {
  const 项 = { 编号: 12, 名: "发票自动化", 完: true, 程序完: true };
  const 得 = TUI.待办格(项, { 需人工数: null, 待办数: null, 文: "—" }, "—");
  assert.equal(得.文, "—");
  assert.equal(得.色, 状态色.未做);
  assert.notEqual(得.文, 状态符.完成);
});

test("#913 13号有漏 1 条：客服主管待办显示 1，不再因程序跑完冒绿 ●", () => {
  const 项 = { 编号: 13, 名: "后台售后漏处理", 完: true, 程序完: true };
  const 得 = TUI.待办格(项, { 需人工数: 1, 文: "13/14 店" }, "13/14 店");
  assert.equal(得.文, "1");
  assert.equal(得.色, 状态色.待办);
});

test("#913 13号有漏 0 条：客服主管待办显示绿色字体 0，不是绿 ●", () => {
  const 项 = { 编号: 13, 名: "后台售后漏处理", 完: true, 程序完: true };
  const 得 = TUI.待办格(项, { 需人工数: 0, 文: "14/14 店" }, "14/14 店");
  assert.equal(得.文, "0");
  assert.equal(得.色, 状态色.完成);
});
