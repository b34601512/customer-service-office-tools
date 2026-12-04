// 群发「需核实」闸门的回归测试（2026-12-04 W12）。
//
// 为什么写它：老板问的是「后续避免」——所以必须证明「标了需核实的待发，没有口令真的发不出去」，
// 不是文档里写了就算。四条各造一个临时工具目录（假群名/假直连/假台账），绝不碰真 outbox、不发真消息。
//
// 跑：node --test 工具/tests/核实闸门.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const 命令行 = "D:/硅基公司/共享/企微工具/消息流/命令行.cjs";
const 假群名 = "假群-W12闸门测试";
const 假群id = "wrW12TESTGROUP001";
const 标了需核实的理由 = "漏处理清单属于实质判断，老板核实后才能发群";

/** 临时环境：假群缓存 + 假直连（只写 outbox，不发任何真消息）+ 临时口令文件。 */
function 造环境() {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "核实闸门-"));
  const 工具 = path.join(根, "工具");
  fs.mkdirSync(path.join(工具, "收件箱"), { recursive: true });
  fs.writeFileSync(path.join(工具, "群名缓存.local.json"), JSON.stringify({ [假群id]: { 名: 假群名 } }), "utf8");

  // 假直连：真直连会发企微；这里只留一条 outbox 记录，证明「放行时才走到传输层」。
  fs.writeFileSync(
    path.join(工具, "直连.mjs"),
    [
      'import fs from "node:fs";',
      'import path from "node:path";',
      'const 到 = path.join(import.meta.dirname, "收件箱", "outbox.jsonl");',
      'fs.mkdirSync(path.dirname(到), { recursive: true });',
      `fs.appendFileSync(到, JSON.stringify({ at: new Date().toISOString(), 目标名: ${JSON.stringify(假群名)}, 成功: true }) + "\\n");`,
      "process.exit(0);",
      "",
    ].join("\n"),
    "utf8",
  );

  // 用例里的口令是运行时随机串，仓库/用例文件里不出现任何明文口令。
  const 密码 = "T" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const 密码文件 = path.join(根, "危险操作密码.local.json");
  fs.writeFileSync(密码文件, JSON.stringify({ 密码 }), "utf8");

  const 待发 = path.join(根, "待发-后台漏处理-20261204-102000.md");
  fs.writeFileSync(待发, "【假正文】拼多多 18 单待商家确认收货\n", "utf8");

  const 跑 = path.join(根, "跑命令行.cjs");
  fs.writeFileSync(
    跑,
    [
      `const { run } = require(${JSON.stringify(命令行)});`,
      `process.exitCode = run({ 工具目录: ${JSON.stringify(工具)}, argv: process.argv.slice(2) });`,
      "",
    ].join("\n"),
    "utf8",
  );

  return {
    根,
    工具,
    待发,
    密码,
    密码文件,
    标记(理由 = 标了需核实的理由) {
      fs.writeFileSync(待发 + ".需核实", 理由 + "\n", "utf8");
    },
    跑(args) {
      const r = spawnSync(process.execPath, [跑, ...args], {
        encoding: "utf8",
        env: { ...process.env, WANQING_PW_FILE: 密码文件 },
      });
      return { 码: r.status, 出: `${r.stdout || ""}${r.stderr || ""}`, err: r.stderr || "" };
    },
    台账() {
      const 副 = path.join(工具, ".state", "发消息台账.jsonl");
      if (!fs.existsSync(副)) return [];
      return fs.readFileSync(副, "utf8").split(/\r?\n/).filter(Boolean).map((x) => JSON.parse(x));
    },
    outbox() {
      const 副 = path.join(工具, "收件箱", "outbox.jsonl");
      if (!fs.existsSync(副)) return [];
      return fs.readFileSync(副, "utf8").split(/\r?\n/).filter(Boolean).map((x) => JSON.parse(x));
    },
    路由票() {
      const 目录 = path.join(工具, ".state", "路由票");
      return fs.existsSync(目录) ? fs.readdirSync(目录) : [];
    },
    清理() {
      fs.rmSync(根, { recursive: true, force: true });
    },
  };
}

const 群发参数 = (环境, 额外 = []) => [
  "--群", 假群名,
  "--理由", "全组都要知道：W12 闸门干跑测试",
  "--file", 环境.待发,
  "--send",
  ...额外,
];

test("有 .需核实、没带 --核实密码 → 退出码 2，一个字都不发", () => {
  const 环境 = 造环境();
  try {
    环境.标记();
    const r = 环境.跑(群发参数(环境));
    assert.strictEqual(r.码, 2, r.出);
    assert.match(r.err, /需老板核实/);
    assert.deepStrictEqual(环境.台账(), [], "拦下时不许记发送台账");
    assert.deepStrictEqual(环境.outbox(), [], "拦下时传输层一次都不该被调用");
    assert.deepStrictEqual(环境.路由票(), [], "拦下时也不许签路由票");
  } finally { 环境.清理(); }
});

test("有 .需核实、密码错 → 退出码 2，零新增", () => {
  const 环境 = 造环境();
  try {
    环境.标记();
    const r = 环境.跑(群发参数(环境, ["--核实密码", "wrong-" + 环境.密码]));
    assert.strictEqual(r.码, 2, r.出);
    assert.match(r.err, /需老板核实/);
    assert.deepStrictEqual(环境.台账(), []);
    assert.deepStrictEqual(环境.outbox(), []);
  } finally { 环境.清理(); }
});

test("有 .需核实、密码对 → 发送成功，台账记 已核实/依据/时间", () => {
  const 环境 = 造环境();
  try {
    环境.标记();
    const r = 环境.跑(群发参数(环境, ["--核实密码", 环境.密码]));
    assert.strictEqual(r.码, 0, r.出);
    assert.strictEqual(环境.outbox().length, 1, "放行后才走到传输层");
    const 台账 = 环境.台账();
    assert.strictEqual(台账.length, 1);
    assert.strictEqual(台账[0].已核实, true);
    assert.strictEqual(台账[0].核实依据, 标了需核实的理由);
    assert.ok(!Number.isNaN(Date.parse(台账[0].核实于)), "核实于必须是 ISO 时间");
  } finally { 环境.清理(); }
});

test("标记文件存在但是空的 → 仍拦（不许 malformed 标记变成放行）", () => {
  const 环境 = 造环境();
  try {
    fs.writeFileSync(环境.待发 + ".需核实", "", "utf8");
    const r = 环境.跑(群发参数(环境));
    assert.strictEqual(r.码, 2, r.出);
    assert.match(r.err, /需老板核实/);
    assert.deepStrictEqual(环境.outbox(), []);
  } finally { 环境.清理(); }
});

test("没有 .需核实（例行点名）→ 正常发送，台账没有 已核实 字段（不回归）", () => {
  const 环境 = 造环境();
  try {
    const r = 环境.跑(群发参数(环境));
    assert.strictEqual(r.码, 0, r.出);
    assert.strictEqual(环境.outbox().length, 1);
    const 台账 = 环境.台账();
    assert.strictEqual(台账.length, 1);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(台账[0], "已核实"), false);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(台账[0], "核实依据"), false);
  } finally { 环境.清理(); }
});
