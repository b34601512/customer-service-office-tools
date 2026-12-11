// 每日巡检跑批「起5号TUI」人工标完成闸单测（2026-12-10 老板令）：
//   首页手工标完成（手工完成-YYYY-MM-DD.json 编号1）→ 自动路径跳过不起窗。
//   全部在系统临时目录造标记文件，绝不读写真实 记录/巡检/。
// 跑：node --test 工具/每日巡检跑批.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  步骤表,
  已人工标完成,
  读手工完成标记,
  今日电话漏接已人工标完成,
  电话漏接编号
} = require("./每日巡检跑批.cjs");

const 今日标记条 = {
  "1": {
    说明: "电话漏接分析",
    标于: "13:33",
    当时实况: "D:/硅基公司/员工/03.巡检员·霍青桐/专项/5.电话漏接分析/电话漏接分析后台/latest_download_…"
  }
};

test("有标记：编号1结构化条在 → 判已人工标完成", () => {
  assert.equal(电话漏接编号, 1);
  assert.equal(已人工标完成(今日标记条), true);
  assert.equal(已人工标完成(今日标记条, 1), true);
});

test("无标记：空对象/别的编号/坏值 → 照常拉起（不误判）", () => {
  assert.equal(已人工标完成({}), false);
  assert.equal(已人工标完成(null), false);
  assert.equal(已人工标完成(undefined), false);
  assert.equal(已人工标完成("1"), false);
  // 只有别的编号被标（ERP 编号3）绝不能误判电话漏接
  assert.equal(已人工标完成({ "3": { 说明: "ERP 未审核", 标于: "14:57" } }), false);
  // 条是 null = 没标过（手工完成.有条 同判据：Boolean(条)）
  assert.equal(已人工标完成({ "1": null }), false);
  assert.equal(已人工标完成({ "1": undefined }), false);
});

test("按天隔离：昨日文件有标记、今日无 → 今日判未标（昨日标记不生效）", () => {
  const 目录 = fs.mkdtempSync(path.join(os.tmpdir(), "跑批标记-测试-"));
  try {
    // 只有昨日那份文件、且编号1已标
    fs.writeFileSync(
      path.join(目录, "手工完成-2026-12-09.json"),
      JSON.stringify({ "1": { 说明: "电话漏接分析", 标于: "16:53", 当时实况: "昨日" } }),
      "utf8"
    );
    // 今日文件根本不存在 → 未标（真源：文件不存在读 {}）
    assert.deepEqual(读手工完成标记("2026-12-10", 目录), {});
    assert.equal(今日电话漏接已人工标完成("2026-12-10", 目录), false);
    // 对照：用昨日日期读则判已标——证明按天分文件，不是读错了文件
    assert.equal(今日电话漏接已人工标完成("2026-12-09", 目录), true);

    // 今日落了编号1标记 → 今日判已标；昨日同日互不串
    fs.writeFileSync(
      path.join(目录, "手工完成-2026-12-10.json"),
      JSON.stringify(今日标记条),
      "utf8"
    );
    assert.equal(今日电话漏接已人工标完成("2026-12-10", 目录), true);
    assert.equal(今日电话漏接已人工标完成("2026-12-11", 目录), false);
  } finally {
    fs.rmSync(目录, { recursive: true, force: true });
  }
});

test("后台售后漏处理步超时＝串行全轮口径 2400s（2026-12-11 老板令串行化）", () => {
  // 依据在 每日巡检跑批.cjs 后台超时 注释：22号日志逐步耗时求和，当前形态整轮 1317/1374s、
  // 最重整轮 2342s（串行上界）→ 2400s。改回 480s 长超时会在串行下中途杀树留孤儿窗。
  const 步 = 步骤表.find((s) => s.名 === "后台售后漏处理");
  assert.ok(步, "步骤表里必须有后台售后漏处理步");
  assert.equal(步.超时, 2400000);
});

test("坏标记文件（坏 JSON）→ 当未标、不抛（不因标记文件坏了误跳起窗）", () => {
  const 目录 = fs.mkdtempSync(path.join(os.tmpdir(), "跑批标记-坏-"));
  try {
    fs.writeFileSync(path.join(目录, "手工完成-2026-12-10.json"), "{坏 json", "utf8");
    assert.deepEqual(读手工完成标记("2026-12-10", 目录), {});
    assert.equal(今日电话漏接已人工标完成("2026-12-10", 目录), false);
  } finally {
    fs.rmSync(目录, { recursive: true, force: true });
  }
});
