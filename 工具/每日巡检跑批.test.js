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
  电话漏接编号,
  证据映射,
  证据文件名,
  写步证据,
  统计证据,
  解析核验输出,
  跑尾核验,
  决定跑批退出码
} = require("./每日巡检跑批.cjs");
const { 核项 } = require("./巡检单.cjs");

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

// ── 第1刀（2026-12-11）：步后证据自动落盘＋尾核验 ──────────────────────────
// 全部在临时目录造 stub 源产物/假步，绝不读写真实 记录/巡检/证据/，绝不真跑巡检步。
const 证据测试日期 = "2026-12-11";
const 证据测试根名 = () => fs.mkdtempSync(path.join(os.tmpdir(), "跑批证据-测试-"));

function 造假源(tmp, 文件名, 内容) {
  const 源目录 = path.join(tmp, "runtime");
  fs.mkdirSync(源目录, { recursive: true });
  const p = path.join(源目录, 文件名);
  fs.writeFileSync(p, typeof 内容 === "string" ? 内容 : JSON.stringify(内容), "utf8");
  return p;
}

function 假结果(覆盖 = {}) {
  return {
    名: "假ERP步", 状态: "✔", 退出码: 0, 输出尾: ["假步输出一行"], ...覆盖
  };
}

const 假映射表 = (源目录) => [
  { 步名: "假ERP步", 编号: 3, 项名: "ERP 未审核", 源文件: [path.join(源目录, "未审核-{日期}-*.json")] },
  { 步名: "假控制台步", 编号: 9, 项名: "自查：遗留浏览器", 源文件: null }
];

function 按巡检单核此证据(证据根, 编号) {
  const 模板 = path.join(证据根, 证据测试日期, `${String(编号).padStart(2, "0")}-*.json`);
  const r = 核项(
    { 编号, 名: "核验用", 产物: { 文件: 模板 } },
    { 日: 证据测试日期, 状态: { 项: {} }, 进程错误: "", 取进程: () => [] }
  );
  return r.态;
}

test("证据映射：只挂证据目录约定六项且步名都在步骤表里（3/4/5/9/11/14）", () => {
  assert.deepEqual(证据映射.map((m) => m.编号), [3, 4, 5, 9, 11, 14]);
  const 步名们 = 步骤表.map((s) => s.名);
  for (const m of 证据映射) assert.ok(步名们.includes(m.步名), `映射步「${m.步名}」必须在步骤表里`);
  // 文件名规矩与 工具/记录证据.cjs 一致（今日 03/09/14 三份实物文件名即对照）
  assert.equal(证据文件名(3, "ERP 未审核"), "03-ERP_未审核.json");
  assert.equal(证据文件名(9, "自查：遗留浏览器"), "09-自查_遗留浏览器.json");
  assert.equal(
    证据文件名(14, "文档遗留扫描（霍青桐自己流程，不在老板 13 项里）"),
    "14-文档遗留扫描（霍青桐自己流程，不在老板_.json"
  );
});

test("exit0＋源产物在 → 新落盘且字段忠实摘录、巡检单核项判 ✔", () => {
  const tmp = 证据测试根名();
  try {
    const stub = { 检查时间: "2026/12/11 09:43:26", 列表总数: 7, 待处理: [], 统计: { 抓到: 7, 待处理: 0 } };
    const 源 = 造假源(tmp, "未审核-20261211-094326.json", stub);
    const 证据根 = path.join(tmp, "证据");
    const 结果 = 假结果();
    const r = 写步证据({ 名: "假ERP步" }, 结果, { 证据根, 日期ISO: 证据测试日期, 映射表: 假映射表(path.dirname(源)), 现在字符串: "2026-12-11 10:00:00" });
    assert.equal(r.态, "新落盘");
    const 证据 = JSON.parse(fs.readFileSync(r.路径, "utf8"));
    assert.equal(证据.编号, 3);
    assert.equal(证据.名, "ERP 未审核");
    assert.equal(证据.步状态, "✔");
    assert.equal(证据.退出码, 0);
    assert.equal(证据.源产物路径.replace(/\\/g, "/"), 源.replace(/\\/g, "/"));
    assert.deepEqual(证据.源产物摘录, stub); // 只抄不算：源 JSON 原样进摘录
    assert.equal(证据.日期, 证据测试日期);
    // --查 兼容：同一文件用巡检单真源 核项 应判 ✔
    assert.equal(按巡检单核此证据(证据根, 3), "✔");
    assert.equal(统计证据([r]).新落盘, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("exit≠0 → 不写证据（保持 ☐ 真卡语义），也不计入落盘三计数", () => {
  const tmp = 证据测试根名();
  try {
    const 源 = 造假源(tmp, "未审核-20261211-094326.json", { 列表总数: 7 });
    const 证据根 = path.join(tmp, "证据");
    const r = 写步证据({ 名: "假ERP步" }, 假结果({ 状态: "❌", 退出码: 1 }), { 证据根, 日期ISO: 证据测试日期, 映射表: 假映射表(path.dirname(源)) });
    assert.equal(r.态, "不写-非0");
    assert.equal(fs.existsSync(path.join(证据根, 证据测试日期)), false);
    assert.deepEqual(统计证据([r]), { 新落盘: 0, 已存在跳过: 0, 失败: 0, 明细: [] });
    // 未映射步同样不写、不计
    const r2 = 写步证据({ 名: "别的步" }, 假结果({ 名: "别的步" }), { 证据根, 日期ISO: 证据测试日期, 映射表: 假映射表(path.dirname(源)) });
    assert.equal(r2.态, "无映射");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("已存在 → 跳过不覆写（含今日并行单式样：同号旧文件保持一字节不动）", () => {
  const tmp = 证据测试根名();
  try {
    const 源 = 造假源(tmp, "未审核-20261211-094326.json", { 列表总数: 999 });
    const 证据根 = path.join(tmp, "证据");
    const 日目录 = path.join(证据根, 证据测试日期);
    fs.mkdirSync(日目录, { recursive: true });
    const 哨兵 = path.join(日目录, "03-ERP_未审核.json");
    const 哨兵原文 = JSON.stringify({ 已落盘: true, 来源: "今日并行单" }) + "\n";
    fs.writeFileSync(哨兵, 哨兵原文, "utf8");
    const r = 写步证据({ 名: "假ERP步" }, 假结果(), { 证据根, 日期ISO: 证据测试日期, 映射表: 假映射表(path.dirname(源)) });
    assert.equal(r.态, "已存在跳过");
    assert.equal(r.路径.replace(/\\/g, "/"), 哨兵.replace(/\\/g, "/"));
    assert.equal(fs.readFileSync(哨兵, "utf8"), 哨兵原文); // 一字节未动
    assert.equal(fs.readdirSync(日目录).length, 1);
    const 计 = 统计证据([r]);
    assert.equal(计.已存在跳过, 1);
    assert.equal(计.新落盘, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("写失败 → 返回失败不抛、步状态不变、计入失败数（模拟证据根下不可写）", () => {
  const tmp = 证据测试根名();
  try {
    const 源 = 造假源(tmp, "未审核-20261211-094326.json", { 列表总数: 7 });
    // 证据根路径上放一个普通文件当「目录」：在其下建日期目录必失败（ENOTDIR/EEXIST）
    const 假根 = path.join(tmp, "占用文件");
    fs.writeFileSync(假根, "我是个文件不是目录", "utf8");
    const 结果 = 假结果();
    const r = 写步证据({ 名: "假ERP步" }, 结果, { 证据根: 假根, 日期ISO: 证据测试日期, 映射表: 假映射表(path.dirname(源)) });
    assert.equal(r.态, "失败");
    assert.match(r.原因, /证据写入失败/);
    assert.equal(结果.状态, "✔"); // 步原状态未被证据层改动
    const 计 = 统计证据([r]);
    assert.equal(计.失败, 1);
    assert.equal(计.明细[0].步名, "假ERP步");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("源产物不存在（exit0 但 runtime 里没今天那份）→ 不写、计失败、不拿旧文件顶账", () => {
  const tmp = 证据测试根名();
  try {
    const 源目录 = path.join(tmp, "runtime");
    fs.mkdirSync(源目录, { recursive: true });
    // 只有昨天的源文件：按今天日期模板找不应命中
    造假源(tmp, "未审核-20261210-094326.json", { 列表总数: 1 });
    const 证据根 = path.join(tmp, "证据");
    const r = 写步证据({ 名: "假ERP步" }, 假结果(), { 证据根, 日期ISO: 证据测试日期, 映射表: 假映射表(源目录) });
    assert.equal(r.态, "失败");
    assert.match(r.原因, /源产物不存在/);
    assert.equal(fs.existsSync(path.join(证据根, 证据测试日期)), false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("控制台源步（无独立 runtime 文件）：exit0 摘录输出尾落盘，空输出则失败", () => {
  const tmp = 证据测试根名();
  try {
    const 证据根 = path.join(tmp, "证据");
    const 映射表 = 假映射表(tmp);
    const 输出尾 = ["【遗留浏览器检查】2026/12/11 09:44:38", "✅ 没有超过阈值的遗留浏览器"];
    const r = 写步证据({ 名: "假控制台步" }, 假结果({ 名: "假控制台步", 输出尾 }), { 证据根, 日期ISO: 证据测试日期, 映射表 });
    assert.equal(r.态, "新落盘");
    const 证据 = JSON.parse(fs.readFileSync(r.路径, "utf8"));
    assert.equal(证据.编号, 9);
    assert.equal(证据.源产物路径, null);
    assert.deepEqual(证据.源产物摘录.输出尾, 输出尾);
    assert.equal(按巡检单核此证据(证据根, 9), "✔");
    // 空输出：没东西可抄 → 失败（换日期目录避免命中上一份已存在）
    const r2 = 写步证据({ 名: "假控制台步" }, 假结果({ 名: "假控制台步", 输出尾: [] }), { 证据根, 日期ISO: "2026-12-12", 映射表 });
    assert.equal(r2.态, "失败");
    assert.match(r2.原因, /源产物不存在/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("尾核验：--查 原文三态与 ☐ 清单原文被解析；exit2 不改跑批总退出码", () => {
  const 假查原文 = [
    "",
    "巡检单核验 2026-12-11　（只读：只查进程/文件/outbox，不动别家项目）",
    "  ✔  3 ERP 未审核",
    "       D:/桌面/木婉清/记录/巡检/证据/2026-12-11/03-ERP_未审核.json 存在",
    "  ☐  6 交接跟进表商品退回核对",
    "       不存在",
    "—— 机器核验：✔ 真核过 11　○ 只有口供 0　☐ 未跑 4（主项 15 项）",
    "☐ 未跑：6 交接跟进表商品退回核对、12 发票自动化",
    "（改单子后要确认：--查 --确认改单；退出码：0 全 ✔／1 单子没确认／2 有 ☐）",
    ""
  ].join("\n");
  const 尾 = 跑尾核验({ 执行器: () => ({ status: 2, stdout: 假查原文, stderr: "" }) });
  assert.equal(尾.退出码, 2);
  assert.equal(尾.真核过, 11);
  assert.equal(尾.口供, 0);
  assert.equal(尾.未跑, 4);
  assert.deepEqual(尾.未跑清单, ["6 交接跟进表商品退回核对", "12 发票自动化"]);
  assert.equal(尾.未跑清单原文, "☐ 未跑：6 交接跟进表商品退回核对、12 发票自动化");
  assert.match(尾.输出原文, /巡检单核验 2026-12-11/);
  // --查 exit2（有真卡点）不得倒灌：步全过 → 跑批码仍 0
  assert.equal(决定跑批退出码([{ 状态: "✔" }, { 状态: "⚠" }, { 状态: "⏭" }], 尾), 0);
  // 步有失败/超时 → 跑批码 1，与尾核验码无关（尾就算 exit0 也救不了失败步）
  assert.equal(决定跑批退出码([{ 状态: "✔" }, { 状态: "❌" }], { 退出码: 0 }), 1);
  assert.equal(决定跑批退出码([{ 状态: "⏱" }], { 退出码: 0 }), 1);
  // 解析不到的原文：计数回 null，不编数
  const 垃圾 = 解析核验输出("完全不是核验输出");
  assert.equal(垃圾.真核过, null);
  assert.equal(垃圾.未跑清单原文, "");
});

test("尾核验执行异常 → 不抛、退出码 null、错误留痕（跑批主流程靠它不中断）", () => {
  const 尾 = 跑尾核验({ 执行器: () => { throw new Error("spawn 假炸"); } });
  assert.equal(尾.退出码, null);
  assert.equal(尾.真核过, null);
  assert.match(尾.错误, /spawn 假炸/);
});
