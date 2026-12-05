// 共享备注引擎（D:/硅基公司/共享/工具/tui/备注引擎.cjs）的回归测试。
//
// 盯三件事（老板 2026-12-05 14:45）：
//   ① `--查 --项 N` 给任意语言 TUI 输出 `{ 单号: 文本 }`，好解析；
//   ② 写自己这一项时绝不破坏别的项目已写的键（3 号后台的键必须原样保留）；
//   ③ 文本清空＝删掉这条备注（不是存一个空壳）。
// 一律用临时 XUNJIAN_RECORDS：绝不动真实的当天文件，也不起任何 TUI 窗口。
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const 引擎路径 = "D:/硅基公司/共享/工具/tui/备注引擎.cjs";
const 引擎 = require(引擎路径);

function 临时目录() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "备注引擎-test-"));
}

/** 每个用例自己一份临时目录，并且用子进程跑 --查（真正验命令行，不是只调函数）。 */
function 跑查(目录, 参) {
  const 果 = spawnSync(process.execPath, [引擎路径, "--查", ...参], {
    encoding: "utf8",
    env: { ...process.env, XUNJIAN_RECORDS: 目录 },
    timeout: 20000,
  });
  assert.strictEqual(果.status, 0, `--查 退出码应为 0，实际 ${果.status}：${果.stderr}`);
  return JSON.parse(果.stdout);
}

test("--查 按项输出 { 单号: 文本 }，别的项不混进来", () => {
  const 目录 = 临时目录();
  try {
    const 原环境 = process.env.XUNJIAN_RECORDS;
    process.env.XUNJIAN_RECORDS = 目录;
    try {
      引擎.设(1, "13800000000", "老板问过");
      引擎.设(3, "SO1046112441677", "3号的备注");
    } finally {
      if (原环境 === undefined) delete process.env.XUNJIAN_RECORDS;
      else process.env.XUNJIAN_RECORDS = 原环境;
    }

    assert.deepStrictEqual(跑查(目录, ["--项", "1"]), { 13800000000: "老板问过" });
    assert.deepStrictEqual(跑查(目录, ["--项", "3"]), { SO1046112441677: "3号的备注" });
    assert.deepStrictEqual(跑查(目录, ["--项", "9"]), {});
  } finally {
    fs.rmSync(目录, { recursive: true, force: true });
  }
});

test("写自己这项时原样保留别的项目写的键（原子合并）", () => {
  const 目录 = 临时目录();
  const 原环境 = process.env.XUNJIAN_RECORDS;
  process.env.XUNJIAN_RECORDS = 目录;
  try {
    const 既有 = {
      "3|SO1046112441677": {
        状态: "开",
        写于: "09:00",
        文本: "3号的备注",
        对话: [{ 谁: "老板", 时: "09:00", 文本: "3号的备注" }],
      },
    };
    const 路径 = 引擎.文件路径();
    fs.mkdirSync(path.dirname(路径), { recursive: true });
    fs.writeFileSync(路径, JSON.stringify(既有, null, 2) + "\n", "utf8");

    引擎.设(1, "13800000000", "5号的备注");

    const 数据 = JSON.parse(fs.readFileSync(路径, "utf8"));
    assert.deepStrictEqual(数据["3|SO1046112441677"], 既有["3|SO1046112441677"]);
    assert.strictEqual(数据["1|13800000000"].文本, "5号的备注");
    assert.strictEqual(引擎.项备注表(1)["13800000000"], "5号的备注");
    // 同号再写一次：文本更新，对话保留且不重复堆同一句
    引擎.设(1, "13800000000", "改过的备注");
    引擎.设(1, "13800000000", "改过的备注");
    const 再读 = JSON.parse(fs.readFileSync(路径, "utf8"))["1|13800000000"];
    assert.strictEqual(再读.文本, "改过的备注");
    assert.strictEqual(再读.对话.filter((句) => 句.文本 === "改过的备注").length, 1);
  } finally {
    if (原环境 === undefined) delete process.env.XUNJIAN_RECORDS;
    else process.env.XUNJIAN_RECORDS = 原环境;
    fs.rmSync(目录, { recursive: true, force: true });
  }
});

test("文本清空＝删除这条备注，别人的键仍在", () => {
  const 目录 = 临时目录();
  const 原环境 = process.env.XUNJIAN_RECORDS;
  process.env.XUNJIAN_RECORDS = 目录;
  try {
    引擎.设(1, "13800000000", "老板问过");
    引擎.设(3, "SO1046112441677", "3号的备注");
    assert.strictEqual(引擎.设(1, "13800000000", "   "), "");

    assert.strictEqual(引擎.有条(1, "13800000000"), false);
    assert.deepStrictEqual(引擎.项备注表(1), {});
    assert.strictEqual(引擎.有条(3, "SO1046112441677"), true);
  } finally {
    if (原环境 === undefined) delete process.env.XUNJIAN_RECORDS;
    else process.env.XUNJIAN_RECORDS = 原环境;
    fs.rmSync(目录, { recursive: true, force: true });
  }
});

test("空单号写不了（不许一条备注串到所有空行）", () => {
  assert.throws(() => 引擎.键(1, "   "), /没有单号/);
});

test("--写 用的是共享编辑弹窗，能画出标题和按键说明（不碰终端）", () => {
  const 编辑 = require("D:/硅基公司/共享/工具/tui/备注编辑.js");
  const 去色 = (文) => String(文).replace(/\x1b\[[0-9;]*m/g, "");
  const 弹 = 编辑.开({ 名: "13800000000", 标题: "写备注", 原文本: "老板问过", 存: () => "" });
  const 框行们 = 编辑.画整窗(弹, 引擎.造框(120));
  const 纯文 = 去色(框行们.join("\n"));

  assert.match(纯文, /写备注 · 13800000000/);
  assert.match(纯文, /老板问过/);
  assert.match(纯文, /Ctrl\+S 保存/);
  assert.match(纯文, /Esc 取消/);
  // 弹窗整体（含框）在 120 列终端里居中，左边留白不为负
  const 居中行们 = 引擎.居中(框行们, 120, 30);
  assert.ok(居中行们.length >= 框行们.length);
  assert.ok(居中行们.every((行) => !/^\s*-\d/.test(行)));
});
