// W51（2026-12-05）：1号 是 TUI＋后台督办两半，少一半不许再说「已经在跑，不动它」。
// 这里只测纯判据和文案，不查真进程（真帧另跑 `--查 客服超时督办 --json` 记回执）。
const test = require("node:test");
const assert = require("node:assert");

const 起TUI = require("../起TUI.cjs");
const 巡检单 = require("../巡检单.cjs");

const 条目 = 起TUI.找条目("客服超时督办");

/** 用假的进程命中喂 查活，不跑 PowerShell */
function 造查(在们) {
  return 起TUI.查活(条目, {
    找进程: (特征) =>
      在们.includes(特征)
        ? [{ pid: 特征 === "startControlCenter.js" ? 11692 : 23456, name: "node.exe" }]
        : [],
    找窗口: () => [],
  });
}

test("W51 ① 两半都在 → 「不动它」并点明 TUI+后台督办 都在", () => {
  const 查 = 造查(["startControlCenter.js", "src/main.js run"]);
  assert.equal(查.全在, true);
  assert.equal(查.半, false);
  const 话 = 起TUI.在跑话(条目, 查);
  assert.match(话, /已经在跑，不动它/);
  assert.match(话, /TUI\+后台督办 都在/);
  assert.match(话, /TUI pid=11692/);
  assert.match(话, /后台督办 pid=23456/);
  assert.doesNotMatch(话, /只起了一半/);
});

test("W51 ② 只有 TUI → 「只起了一半」，点出后台督办缺，且绝不含「不动它」", () => {
  const 查 = 造查(["startControlCenter.js"]);
  assert.equal(查.全在, false);
  assert.equal(查.半, true);
  const 话 = 起TUI.在跑话(条目, 查);
  assert.match(话, /只起了一半/);
  assert.match(话, /TUI 在（pid 11692）/);
  assert.match(话, /后台督办没在跑/);
  assert.match(话, /按「后台启动」/);
  assert.doesNotMatch(话, /不动它/);
});

test("W51 ③ 两半都没有 → 照旧「没在跑」", () => {
  const 查 = 造查([]);
  assert.equal(查.全在, false);
  assert.equal(查.半, false);
  assert.equal(查.活, false);
  assert.equal(起TUI.在跑话(条目, 查), "客服超时督办 没在跑");
});

test("W51 认进程全部 优先于旧的 认进程，旧条目继续用单串", () => {
  assert.deepEqual(起TUI.认串们(条目), ["startControlCenter.js", "src/main.js run"]);
  assert.deepEqual(起TUI.认串们(起TUI.找条目("电话漏接分析")), ["cli.py"]);
});

test("W51 斜杠方向不误判：src/main.js run 对得上实际 src\\main.js run", () => {
  assert.equal(起TUI.规整("node src\\main.js run"), 起TUI.规整("node src/main.js run"));
  // 巡检单.cjs 早就会把 \ 规整成 /；这里锁住 15 号判据的写法
  const 命中 = 巡检单.找进程(["src/main.js run"], [
    { pid: 1, 名: "node.exe", 命令: "node src\\main.js run" },
  ]);
  assert.equal(命中[0].命中.length, 1);
});
