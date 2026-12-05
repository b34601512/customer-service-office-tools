// issue #902(a) 交接跟进表「商品退回核对」：要能看出这单勾了没、自动检测到什么、结论是什么。
// 数据源 json 里本来就有 登记状态/退回自动检测/结论，TUI 只原样显示——这几条断言防的就是「在界面里另算一遍」。
// 跑：node --test 客服工作巡检/tests/单据明细列.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const 项详情 = require("../tui/项详情");
const { 造明细页 } = require("../tui/明细TUI");

test("#902(a) 第 6 项明细必须有「登记状态/退回自动检测/结论」三列", () => {
  const 列名 = 项详情.来源表["6"].列.map(([名]) => 名);
  for (const 名 of ["行号", "店铺", "单号", "登记状态", "退回自动检测", "结论", "问题描述"]) {
    assert.ok(列名.includes(名), `少了「${名}」列：${列名.join("/")}`);
  }
});

test("#902(a) 三列取的是 json 原值，不重算、不改写", () => {
  const 源 = 项详情.来源表["6"];
  // 取 2026-10-22 那份真实文件里的一行原值（登记状态=已结案、结论=按丢件处理…）
  const 原行 = {
    行号: 1893,
    店铺: "天猫1店",
    单号: "3300000000000000001",
    登记状态: "已结案",
    退回自动检测: "0",
    结论: "按丢件处理，快递理赔，无需跟进退回",
    问题描述: "确认货物是否退回",
    五列全空: true,
    追查结论: "不重算我",
  };
  const 值 = 项详情.行值(源, 原行);
  const 取 = (名) => 值[源.列.findIndex(([列]) => 列 === 名)];
  assert.equal(取("登记状态"), "已结案");
  assert.equal(取("退回自动检测"), "0");
  assert.equal(取("结论"), "按丢件处理，快递理赔，无需跟进退回");
  assert.equal(取("问题描述"), "确认货物是否退回");
});

test("#902(a) 缺失字段显示空，不许自己编一句「未勾选」", () => {
  const 源 = 项详情.来源表["6"];
  const 值 = 项详情.行值(源, { 行号: 1, 店铺: "京东1店", 单号: "1" });
  const 取 = (名) => 值[源.列.findIndex(([列]) => 列 === 名)];
  assert.equal(取("登记状态"), "");
  assert.equal(取("退回自动检测"), "");
  assert.equal(取("结论"), "");
});

test("#902(a) 今天的真实明细：列头与行值一一对齐（同一份 json 同一行）", () => {
  const 详情 = 项详情.取详情(6);
  assert.ok(详情.列头.length > 0, "今天没有第 6 项明细文件");
  assert.equal(详情.列头.length, 详情.行们[0].length, "列头与行值数量对不上");
  assert.equal(详情.列头.map((h) => h.文).includes("退回自动检测"), true);
  // issue #902：老板要看的「表格里那格勾」必须原样在列里，且明细页开头有全表分布
  assert.equal(详情.列头.map((h) => h.文).includes("已完结"), true, "少了「已完结」列");
  assert.match(详情.计数文, /^全表 \d+ 行：☑已完结 \d+ \/ ☐未完结 \d+$/, 详情.计数文);
});

// ── #902：「是否已完结」原字符 / 旧 json 不许假装没勾 ─────────────────────────────
const 今天紧凑 = () => new Date().toLocaleDateString("sv-SE").replace(/-/g, "");

function 造今日文件(数据) {
  const 目录 = fs.mkdtempSync(path.join(os.tmpdir(), "已完结列-"));
  fs.writeFileSync(path.join(目录, `售后问题待跟进-未完结-${今天紧凑()}.json`), JSON.stringify(数据));
  return 目录;
}

function 用目录(目录, 跑) {
  const 原 = 项详情.来源表["6"].目录;
  项详情.来源表["6"].目录 = 目录;
  try {
    return 跑();
  } finally {
    项详情.来源表["6"].目录 = 原;
    fs.rmSync(目录, { recursive: true, force: true });
  }
}

const 两行 = [
  { 行号: 1, 店铺: "天猫2店", 单号: "A1", 问题描述: "确认货物是否退回" },
  { 行号: 2, 店铺: "京东1店", 单号: "B1", 问题描述: "确认货物是否退回" },
];

const 底稿 = (行们, 统计 = { 已完结: 2345, 未完结: 15 }) => ({
  生成时间: new Date().toISOString(),
  表格规模: { 真实数据行: 2360 },
  统计,
  未完结清单: 行们,
});

test("#902 列头「已完结」直接显示表里的 ☐/☑，不翻译", () => {
  const 目录 = 造今日文件(
    底稿([
      { ...两行[0], 是否已完结: "☐" },
      { ...两行[1], 是否已完结: "☑" },
    ]),
  );
  用目录(目录, () => {
    const 数 = 项详情.取详情(6);
    const 位 = 数.列头.findIndex((h) => h.文 === "已完结");
    assert.ok(位 >= 0, `没有「已完结」列：${数.列头.map((h) => h.文).join("/")}`);
    assert.deepEqual(数.行们.map((r) => r[位]), ["☐", "☑"]);
    assert.equal(数.计数文, "全表 2360 行：☑已完结 2345 / ☐未完结 15");
  });
});

test("#902 旧 json 没带「是否已完结」：行内写 —，明说要重跑，不显示 ☐", () => {
  const 目录 = 造今日文件(底稿(两行));
  用目录(目录, () => {
    const 数 = 项详情.取详情(6);
    const 位 = 数.列头.findIndex((h) => h.文 === "已完结");
    assert.deepEqual(数.行们.map((r) => r[位]), ["—", "—"], "旧 json 被显示成了 ☐");
    assert.ok(
      数.提示们.includes("—（这份结果没带「是否已完结」，要重跑交接表检查）"),
      `提示不对：${JSON.stringify(数.提示们)}`,
    );
  });
});

test("#902 统计缺了就算不出来写 —：全表行数/已完结数不许自己编", () => {
  const 目录 = 造今日文件({ 生成时间: new Date().toISOString(), 未完结清单: [{ ...两行[0], 是否已完结: "☐" }] });
  用目录(目录, () => {
    const 数 = 项详情.取详情(6);
    assert.equal(数.计数文, "全表 — 行：☑已完结 — / ☐未完结 —");
  });
});

test("#915 交接跟进表：明细页按 Tab 在未完结/全表间切换（全表能看到 ☑）", () => {
  const 列头 = [{ 文: "是否已完结", 宽: 8 }, { 文: "单号", 宽: 10 }];
  const 未完结 = {
    编号: 6,
    标题: "交接跟进表",
    文件: "未完结.json",
    时间: null,
    列头,
    列宽: [8, 10],
    行们: [["☐", "A"]],
    说明: "",
    计数文: "全表 2 行：☑已完结 1 / ☐未完结 1",
    提示们: [],
  };
  const 全表 = {
    ...未完结,
    标题: "交接跟进表（全表）",
    文件: "全表.json",
    行们: [["☑", "A"], ["☐", "B"]],
    全表: true,
  };
  未完结.全表 = 全表;
  const app = { 选中: 0, columns: 80, contentHeight: 30, requestRender() {}, 详情: 未完结 };
  const 页 = 造明细页({ 标题: "交接跟进表", 取数据: () => app.详情 });
  页.handleKey("tab", app);
  assert.equal(app.详情, 全表, "Tab 没切到全表");
  assert.equal(app.详情.行们.length, 2);
  assert.equal(app.详情.行们[0][0], "☑");
  页.handleKey("tab", app);
  assert.equal(app.详情, 未完结, "Tab 没切回未完结");
});
