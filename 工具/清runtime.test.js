// 清runtime.cjs 的单测：全部在系统临时目录里造，绝不读写真实 runtime / 真实备份目录。
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { 文件名日, 退天, 计划, 执行, 取参, 默认天数 } = require("./清runtime.cjs");

function 造根(件们) {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "清runtime-测试-"));
  for (const [名, 内容] of Object.entries(件们)) {
    fs.writeFileSync(path.join(根, 名), 内容 || "{}", "utf8");
  }
  return 根;
}

test("文件名取日期：紧凑、横线、无日期三种都要认对", () => {
  assert.equal(文件名日("改单表-20261204-122544.json"), "2026-12-04");
  assert.equal(文件名日("交接表-核对-2026-12-04T01-24-50.json"), "2026-12-04");
  assert.equal(文件名日("未审核-20261019-100000-离线.json"), "2026-10-19");
  assert.equal(文件名日("读表-改单表-原始.json"), "");
  assert.equal(文件名日("改单表-2026120.json"), ""); // 半截日期不算，宁可不动
});

test("天数边界：保留 N 个自然日，截止日当天和今天一份不动", () => {
  const 根 = 造根({
    "x-20261019-090000.json": "a".repeat(10),
    "x-20261104-090000.json": "a".repeat(20),
    "x-20261105-090000.json": "a".repeat(30),
    "x-20261204-090000.json": "a".repeat(40),
    "x-20261204-120000.json": "a".repeat(50),
  });
  try {
    const 算 = 计划({ 目录: 根, 天数: 30, 今天: "2026-12-04" });
    assert.equal(算.截止, "2026-11-05");
    assert.deepEqual(算.移出.map((x) => x.日期), ["2026-10-19", "2026-11-04"]);
    assert.equal(算.保留.length, 3);
    assert.equal(算.最老, "2026-10-19");
    assert.equal(算.最新, "2026-12-04");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("同一天多份绝不因为份数多被清（天数=1 时今天全留）", () => {
  const 根 = 造根({
    "x-20261204-080000.json": "{}",
    "x-20261204-090000.json": "{}",
    "x-20261204-100000.json": "{}",
    "x-20261203-235959.json": "{}",
  });
  try {
    const 算 = 计划({ 目录: 根, 天数: 1, 今天: "2026-12-04" });
    assert.equal(算.截止, "2026-12-04");
    assert.equal(算.保留.length, 3);
    assert.deepEqual(算.移出.map((x) => x.日期), ["2026-12-03"]);
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("离线件不看天数一律出根；无日期文件当常驻输入不动；子目录不碰", () => {
  const 根 = 造根({
    "未审核-20261204-100000-离线.json": "{}", // 今天的离线件也要出根
    "改单表-20261204-100001.json": "{}",
    "读表-改单表-原始.json": "{}",
    "备注.txt": "不是 json",
  });
  fs.mkdirSync(path.join(根, "离线"));
  fs.writeFileSync(path.join(根, "离线", "旧.json"), "{}", "utf8");
  try {
    const 算 = 计划({ 目录: 根, 天数: 30, 今天: "2026-12-04" });
    assert.equal(算.总数, 3); // 只数顶层 json
    assert.deepEqual(算.离线件.map((x) => x.文件), ["未审核-20261204-100000-离线.json"]);
    assert.deepEqual(算.无日期.map((x) => x.文件), ["读表-改单表-原始.json"]);
    assert.equal(算.移出.length, 0);
    assert.equal(算.保留.length, 1);
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("干跑（只算计划）绝不改盘上任何东西", () => {
  const 根 = 造根({ "x-20260101-090000.json": "{}" });
  try {
    const 前 = fs.readdirSync(根).sort();
    const 算 = 计划({ 目录: 根, 天数: 30, 今天: "2026-12-04" });
    assert.equal(算.移出.length, 1);
    assert.deepEqual(fs.readdirSync(根).sort(), 前);
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("--执行：先备份、核对大小、再删源；无日期与界内不动", () => {
  const 根 = 造根({
    "x-20260101-090000.json": "老".repeat(10),
    "x-20261204-090000.json": "今".repeat(5),
    "读表-改单表-原始.json": "常驻",
  });
  const 备份根 = fs.mkdtempSync(path.join(os.tmpdir(), "清runtime-备份-"));
  const 证据根 = fs.mkdtempSync(path.join(os.tmpdir(), "清runtime-证据-"));
  try {
    const 结果 = 执行({ 目录: 根, 天数: 30, 今天: "2026-12-04", 备份根, 证据根 });
    assert.equal(结果.失败项.length, 0);
    assert.equal(结果.已移出.length, 1);
    assert.equal(fs.existsSync(path.join(根, "x-20260101-090000.json")), false);
    const 备份件 = path.join(结果.备份目录, "x-20260101-090000.json");
    assert.equal(fs.existsSync(备份件), true);
    assert.equal(fs.readFileSync(备份件, "utf8"), "老".repeat(10));
    // 界内与无日期原样还在
    assert.equal(fs.existsSync(path.join(根, "x-20261204-090000.json")), true);
    assert.equal(fs.existsSync(path.join(根, "读表-改单表-原始.json")), true);
    // 证据落盘且写的是「执行」
    const 证据件 = path.join(证据根, "2026-12-04");
    const 名 = fs.readdirSync(证据件).filter((n) => n.startsWith("runtime清理-"));
    assert.equal(名.length, 1);
    const 证 = JSON.parse(fs.readFileSync(path.join(证据件, 名[0]), "utf8"));
    assert.equal(证.模式, "执行");
    assert.equal(证.移出数, 1);
    assert.equal(证.失败项.length, 0);
  } finally {
    for (const d of [根, 备份根, 证据根]) fs.rmSync(d, { recursive: true, force: true });
  }
});

test("--执行：离线件搬进备份的 离线/ 子目录（不看天数）", () => {
  const 根 = 造根({ "未审核-20261204-100000-离线.json": "{}" });
  const 备份根 = fs.mkdtempSync(path.join(os.tmpdir(), "清runtime-备份-"));
  const 证据根 = fs.mkdtempSync(path.join(os.tmpdir(), "清runtime-证据-"));
  try {
    const 结果 = 执行({ 目录: 根, 天数: 30, 今天: "2026-12-04", 备份根, 证据根 });
    assert.equal(结果.失败项.length, 0);
    assert.equal(fs.existsSync(path.join(根, "未审核-20261204-100000-离线.json")), false);
    assert.equal(fs.existsSync(path.join(结果.备份目录, "离线", "未审核-20261204-100000-离线.json")), true);
  } finally {
    for (const d of [根, 备份根, 证据根]) fs.rmSync(d, { recursive: true, force: true });
  }
});

test("--执行：任何一份搬失败就停手——后面的一份都不许动", () => {
  const 根 = 造根({
    "a-20260101-090000.json": "a".repeat(10),
    "b-20260102-090000.json": "b".repeat(10),
    "c-20260103-090000.json": "c".repeat(10),
  });
  const 备份根 = fs.mkdtempSync(path.join(os.tmpdir(), "清runtime-备份-"));
  const 证据根 = fs.mkdtempSync(path.join(os.tmpdir(), "清runtime-证据-"));
  let 第几次 = 0;
  const 坏复制 = (源, 目标) => {
    第几次++;
    if (第几次 === 2) throw new Error("模拟磁盘满");
    fs.copyFileSync(源, 目标);
  };
  try {
    const 结果 = 执行({ 目录: 根, 天数: 30, 今天: "2026-12-04", 备份根, 证据根, 复制: 坏复制 });
    assert.equal(结果.失败项.length, 1);
    assert.equal(结果.失败项[0].文件, "b-20260102-090000.json");
    assert.equal(结果.失败项[0].源还在, true); // 核对没过时源必须还在
    assert.deepEqual(结果.已移出.map((x) => x.文件), ["a-20260101-090000.json"]);
    // 第三份没被碰
    assert.equal(fs.existsSync(path.join(根, "c-20260103-090000.json")), true);
    const 证 = JSON.parse(
      fs.readFileSync(path.join(证据根, "2026-12-04", fs.readdirSync(path.join(证据根, "2026-12-04"))[0]), "utf8"),
    );
    assert.equal(证.失败项.length, 1);
  } finally {
    for (const d of [根, 备份根, 证据根]) fs.rmSync(d, { recursive: true, force: true });
  }
});

test("--执行后目录 mtime 原样还原（不然看板会把「搬旧文件」当成「刚跑过」）", () => {
  const 根 = 造根({ "x-20260101-090000.json": "{}", "x-20261204-090000.json": "{}" });
  const 备份根 = fs.mkdtempSync(path.join(os.tmpdir(), "清runtime-备份-"));
  const 老时 = new Date(2026, 11, 4, 9, 45, 0);
  fs.utimesSync(根, 老时, 老时);
  try {
    const 结果 = 执行({ 目录: 根, 天数: 30, 今天: "2026-12-04", 备份根 });
    assert.equal(结果.已移出.length, 1);
    const 后 = fs.statSync(根).mtime;
    assert.equal(后.getTime(), 老时.getTime());
  } finally {
    for (const d of [根, 备份根]) fs.rmSync(d, { recursive: true, force: true });
  }
});

test("参数：天数默认 30、非法天数/未知参数要报错", () => {
  assert.equal(取参([]).天数, 默认天数);
  assert.equal(取参(["--天数", "90"]).天数, 90);
  assert.throws(() => 取参(["--天数", "0"]), /正整数/);
  assert.throws(() => 取参(["--天数", "abc"]), /正整数/);
  assert.throws(() => 取参(["--乱写"]), /不认识的参数/);
});

test("退天跨月跨年算对", () => {
  assert.equal(退天("2026-12-04", 29), "2026-11-05");
  assert.equal(退天("2027-01-01", 1), "2026-12-31");
  assert.equal(退天("2026-03-01", 1), "2026-02-28");
});
