// 老板反馈收集器：TUI 上写的东西必须能被读到（黎路遥 2026-12-03：「这些也是我给你的一些反馈信息」）。
// 两条主线：按巡检项存的 备注/要我做/手工完成，和 #902 新增的「按订单存」的单据备注。
// 跑：node --test 工具/tests/读老板反馈.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const 脚本 = path.join(__dirname, "..", "读老板反馈.cjs");

function 本地日(偏移天 = 0) {
  return new Date(Date.now() - 偏移天 * 86400000).toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
}

function 造环境() {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "读老板反馈-"));
  return {
    根,
    写(名, 数据) {
      fs.writeFileSync(path.join(根, 名), JSON.stringify(数据, null, 2), "utf8");
    },
    跑(参数们) {
      const r = spawnSync(process.execPath, [脚本, ...参数们], {
        encoding: "utf8",
        env: { ...process.env, XUNJIAN_RECORDS: 根 },
      });
      return { 码: r.status, 出: `${r.stdout || ""}${r.stderr || ""}` };
    },
    清() {
      fs.rmSync(根, { recursive: true, force: true });
    },
  };
}

test("单据备注能被读到（#902：老板按单问的问题不许白写）", () => {
  const 环 = 造环境();
  const 日 = 本地日();
  环.写(`单据备注-${日}.json`, {
    "6|3316605818054008763": {
      状态: "开",
      写于: "17:52",
      文本: "这单退回了没？仓库说没收到",
      对话: [{ 谁: "老板", 时: "17:52", 文本: "这单退回了没？仓库说没收到" }],
    },
  });
  try {
    const r = 环.跑(["--json", "--天", "1"]);
    assert.equal(r.码, 0, r.出);
    const 得 = JSON.parse(r.出);
    assert.equal(得.条数, 1, r.出);
    const 条 = 得.项[0];
    assert.equal(条.来源, "总看板·单据备注");
    assert.equal(条.编号, 6);
    assert.equal(条.单号, "3316605818054008763");
    assert.match(条.项, /交接跟进表商品退回核对/);
    assert.match(条.项, /单号 3316605818054008763/);
    assert.equal(条.状态, "开");
    assert.match(条.文本, /这单退回了没/);
    assert.equal(条.对话[0].谁, "老板");
  } finally {
    环.清();
  }
});

test("同一张单跨天反复改：按「项编号+单号」只留最后一条", () => {
  const 环 = 造环境();
  const 今 = 本地日(0);
  const 昨 = 本地日(1);
  环.写(`单据备注-${昨}.json`, { "6|ORDER-X": { 状态: "开", 写于: "17:50", 文本: "第一版" } });
  环.写(`单据备注-${今}.json`, { "6|ORDER-X": { 状态: "已答", 写于: "09:10", 文本: "第二版" } });
  try {
    const r = 环.跑(["--json", "--天", "2"]);
    const 得 = JSON.parse(r.出);
    const 同单 = 得.项.filter((x) => x.单号 === "ORDER-X");
    assert.equal(同单.length, 1, `同一张单被列了 ${同单.length} 条：${r.出}`);
    assert.equal(同单[0].文本, "第二版", "留下的不是最后一条");
    assert.equal(同单[0].状态, "已答");
  } finally {
    环.清();
  }
});

test("已关的单据备注不再提醒（历史还在文件里）", () => {
  const 环 = 造环境();
  环.写(`单据备注-${本地日()}.json`, {
    "6|CLOSED1": { 状态: "已关", 写于: "10:00", 文本: "这单已经解决了" },
  });
  try {
    const r = 环.跑(["--json", "--天", "1"]);
    const 得 = JSON.parse(r.出);
    assert.equal(得.条数, 0, r.出);
  } finally {
    环.清();
  }
});

test("项备注与单据备注两条线都读，互不覆盖", () => {
  const 环 = 造环境();
  const 日 = 本地日();
  环.写(`备注-${日}.json`, { 6: { 状态: "开", 写于: "08:00", 文本: "整项的备注" } });
  环.写(`单据备注-${日}.json`, { "6|ORDER-Y": { 状态: "开", 写于: "09:00", 文本: "这张单的备注" } });
  try {
    const 得 = JSON.parse(环.跑(["--json", "--天", "1"]).出);
    const 项备注 = 得.项.find((x) => x.文本 === "整项的备注");
    const 单据 = 得.项.find((x) => x.文本 === "这张单的备注");
    assert.ok(项备注 && !项备注.来源, "项备注丢了或来源被串了");
    assert.ok(单据 && 单据.来源 === "总看板·单据备注", "单据备注丢了或来源不对");
  } finally {
    环.清();
  }
});

test("--自检 通过（临时目录造数，不碰真实记录）", () => {
  const 环 = 造环境();
  try {
    const r = 环.跑(["--自检"]);
    assert.equal(r.码, 0, r.出);
    assert.match(r.出, /自检通过/);
  } finally {
    环.清();
  }
});
