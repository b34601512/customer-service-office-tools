"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

const 引擎 = require("../tui/新鲜度引擎");
const 弹窗 = require("../tui/新鲜度弹窗");
const { 造清单页, 算列宽 } = require("../tui/总巡检TUI");

test("解析时长输入支持秒/分/时/关闭与非法拒绝", () => {
  assert.equal(引擎.解析时长输入("0"), 0);
  assert.equal(引擎.解析时长输入("关"), 0);
  assert.equal(引擎.解析时长输入("30"), 30);
  assert.equal(引擎.解析时长输入("30s"), 30);
  assert.equal(引擎.解析时长输入("5m"), 300);
  assert.equal(引擎.解析时长输入("5分"), 300);
  assert.equal(引擎.解析时长输入("1h"), 3600);
  assert.equal(引擎.解析时长输入("abc"), null);
  assert.equal(引擎.解析时长输入(""), null);
});

test("配置读写与三色新鲜度计算", () => {
  const tmp = path.join(os.tmpdir(), `freshness-test-${Date.now()}.json`);
  try {
    引擎.设自动刷新(999, 120, tmp);
    const cfg = 引擎.取项配置(999, tmp);
    assert.equal(cfg.自动刷新秒, 120);
    assert.equal(cfg.阈值秒, 120);

    const now = 1_700_000_000_000;
    // 20秒前 → brightGreen
    const s1 = 引擎.算新鲜度(999, now - 20_000, now, tmp);
    assert.equal(s1.color, "brightGreen");
    assert.equal(s1.stale, false);
    // 90秒前 → brightYellow
    const s2 = 引擎.算新鲜度(999, now - 90_000, now, tmp);
    assert.equal(s2.color, "brightYellow");
    assert.equal(s2.stale, false);
    // 130秒前 (>= 120s) → brightRed & stale
    const s3 = 引擎.算新鲜度(999, now - 130_000, now, tmp);
    assert.equal(s3.color, "brightRed");
    assert.equal(s3.stale, true);

    const bar = 引擎.渲染新鲜度条(999, now - 20_000, 16, now, tmp);
    assert.ok(bar.includes("新鲜度"));
    assert.ok(bar.includes("2分"));

    const cell = 引擎.渲染清单格(999, now, tmp);
    assert.ok(cell.文.includes("/2分"));
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
});

test("自动刷新设置弹窗按键与保存", () => {
  const tmp = path.join(os.tmpdir(), `freshness-modal-${Date.now()}.json`);
  const prev = process.env.FRESHNESS_CONFIG_PATH;
  process.env.FRESHNESS_CONFIG_PATH = tmp;
  try {
    let saved = null;
    const 弹 = 弹窗.开({ 编号: 4, 项名: "补差表", 存后: (s) => { saved = s; } });
    弹窗.处理键("3", 弹);
    弹窗.处理键("m", 弹);
    const r = 弹窗.处理键("enter", 弹);
    assert.equal(r.关了, true);
    assert.equal(saved, 180);
    assert.equal(引擎.取项配置(4, tmp).自动刷新秒, 180);
    const lines = 弹窗.画(弹, 100);
    assert.ok(lines.length > 5);
  } finally {
    if (prev === undefined) delete process.env.FRESHNESS_CONFIG_PATH;
    else process.env.FRESHNESS_CONFIG_PATH = prev;
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
});

test("总巡检TUI包含5列与新鲜度渲染不报错", () => {
  const w = 算列宽(120);
  assert.equal(w.列数, 5);
  assert.equal(w.鲜, 14);
  const 页 = 造清单页();
  const app = { columns: 120, contentHeight: 35, 选中: 0, 提示: "", 相位: 0, running: false };
  const 行们 = 页.render(app);
  assert.ok(行们.some((l) => l.includes("数据新鲜度")));
});
