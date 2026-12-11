// 每日巡检跑批「起电话漏接分析TUI」人工标完成闸单测（2026-12-10 老板令）：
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
  决定跑批退出码,
  文件登录探针,
  跑登录预检,
  从CSV文件名取供数日期,
  读京东仓供数日期,
  供数日期判据命中,
  写供数待续跑标记,
  执行续交接,
  从群名缓存取群名,
  取改单单号集,
  生成例行直发理由,
  执行例行直发尾段,
  例行直发虚拟步,
  进程在跑,
  取跑批锁,
  释跑批锁,
  跑批报告文件名,
  写跑批报告,
  从点名正文解析单号集
} = require("./每日巡检跑批.cjs");
const { 核项 } = require("./巡检单.cjs");
const { 记一条 } = require("./记录证据.cjs");
const { spawnSync } = require("node:child_process");

const 今日标记条 = {
  "1": {
    说明: "电话漏接分析",
    标于: "13:33",
    当时实况: "D:/硅基公司/员工/03.巡检员·霍青桐/专项/电话漏接分析/电话漏接分析后台/latest_download_…"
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
  // #957（2026-12-11 老板令：补差表不发消息，只在总览标数量）：补差步不许再带任何发送开关，
  //   否则明日跑批又会产待发件。只钉补差这一步，不动改单表等仍在用待发的步。
  const 补差步 = 步骤表.find((s) => s.名 === "补差表");
  assert.ok(补差步, "步骤表里必须有补差表步");
  assert.deepEqual(补差步.参数, [], "补差步参数必须为空（不发消息、不落待发件）");
  assert.ok(!补差步.参数.some((p) => String(p).startsWith("--发")), "补差步不许带 --发… 开关");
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

// ── 第2/3刀（2026-12-11）：登录预检＋交接供数续跑＋例行直发尾段 ──────────────
// 全部临时目录＋假执行器，绝不真发企微、绝不真跑交接步、绝不读写真实 记录/巡检/ 与台账。
const 刀日期 = "2026-12-11";
const 刀日期数 = "20261211";
const 刀tmp = (前缀) => fs.mkdtempSync(path.join(os.tmpdir(), 前缀));

test("登录预检：今日留档有效/失效三态文件判定，无今日留档=未知，探针异常不抛", () => {
  const tmp = 刀tmp("跑批预检-测试-");
  try {
    const 发票目录 = path.join(tmp, "发票留档");
    const 后台目录 = path.join(tmp, "后台留档");
    fs.mkdirSync(发票目录, { recursive: true });
    fs.mkdirSync(后台目录, { recursive: true });
    fs.writeFileSync(path.join(发票目录, `同步留档-${刀日期数}.jsonl`), '{"平台":"抖音","读取":2}\n', "utf8");
    let r = 跑登录预检({ 日期ISO: 刀日期, 发票留档目录: 发票目录, 后台留档目录: 后台目录 });
    assert.equal(r.清单.find((x) => x.步名 === "发票巡检").态, "有效");
    assert.equal(r.清单.find((x) => x.步名 === "后台售后漏处理").态, "未知");
    assert.match(r.原文行, /发票自动化（发票巡检步）=有效/);
    assert.match(r.原文行, /后台售后漏处理=未知/);
    // 今日留档含滑块线索 → 失效需人工（不冒充页面判定，只报今日留档原文线索）
    fs.writeFileSync(path.join(发票目录, `同步留档-${刀日期数}.jsonl`), "京东8店 滑块验证，请人工处理\n", "utf8");
    r = 跑登录预检({ 日期ISO: 刀日期, 发票留档目录: 发票目录, 后台留档目录: 后台目录 });
    assert.equal(r.清单[0].态, "失效需人工");
    assert.match(r.清单[0].依据, /滑块/);
    // 探针抛错 → 未知且不抛（预检异常不中断跑批、不跳步的契约靠这条）
    const r2 = 跑登录预检({ 探针: () => { throw new Error("探针假炸"); } });
    assert.deepEqual(r2.清单.map((x) => x.态), ["未知", "未知"]);
    assert.match(r2.原文行, /探针异常：探针假炸/);
    // 目标步过滤：本次不含发票/后台步 → 空清单跳过行
    const r3 = 跑登录预检({ 目标步名们: ["交接跟进表"] });
    assert.deepEqual(r3.清单, []);
    assert.match(r3.原文行, /跳过/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

function 造导入状态(路径, csv名, 时间) {
  fs.mkdirSync(path.dirname(路径), { recursive: true });
  fs.writeFileSync(路径, JSON.stringify({ csv: `..\\runtime\\jd\\${csv名}`, 时间, 写后行数: 406 }), "utf8");
  return 路径;
}

test("供数日期读法：CSV文件名三式＋导入状态取mtime最新＋时间兜底（仿交接表核对.cjs）", () => {
  assert.equal(从CSV文件名取供数日期("京东仓退货-20261210.csv"), "2026-12-10");
  assert.equal(从CSV文件名取供数日期("jd-warehouse-returns-2026-12-10.csv"), "2026-12-10");
  assert.equal(从CSV文件名取供数日期("京东仓退货-2026-12-10.csv"), "2026-12-10");
  assert.equal(从CSV文件名取供数日期("别的.csv"), "");
  const tmp = 刀tmp("跑批供数-测试-");
  try {
    const 旧 = 造导入状态(path.join(tmp, "旧", "京东仓退货数据-导入状态.json"), "京东仓退货-20261209.csv", "2026-12-09T03:00:00.000Z");
    const 新 = 造导入状态(path.join(tmp, "新", "京东仓退货数据-导入状态.json"), "京东仓退货-20261210.csv", "2026-12-10T03:03:56.448Z");
    fs.utimesSync(旧, new Date("2026-12-09T00:00:00"), new Date("2026-12-09T00:00:00"));
    fs.utimesSync(新, new Date("2026-12-10T00:00:00"), new Date("2026-12-10T00:00:00"));
    const r = 读京东仓供数日期([旧, 新]);
    assert.equal(r.日期, "2026-12-10");
    assert.match(r.来源, /csv 文件名/);
    // csv 名无日期 → 按「时间」字段（真源同判据）
    const 兜底 = 造导入状态(path.join(tmp, "兜", "京东仓退货数据-导入状态.json"), "导出.csv", "2026-12-11T01:02:03.000Z");
    assert.equal(读京东仓供数日期([兜底]).日期, "2026-12-11");
    // 真实文案判据
    assert.equal(供数日期判据命中("⛔ 日期陈旧告警：金山『京东仓退货数据』最近一次写入是 2026-12-10，不是今天 2026-12-11（不静默读旧）"), true);
    assert.equal(供数日期判据命中("普通失败"), false);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

const 供数失败结果 = {
  名: "交接跟进表", 状态: "❌", 退出码: 2,
  备注: "京东仓数据日期陈旧 → 需先跑 29 号程英供数，供完再核（不代跑、不拿旧数据出名单）",
  输出尾: [
    "京东仓数据日期：2026-12-10（30号导入状态）——只核日期，不代跑 29 号的更新",
    "⛔ 日期陈旧告警：金山『京东仓退货数据』最近一次写入是 2026-12-10，不是今天 2026-12-11（不静默读旧）",
    "供数归 29 号程英——报她，等她那边的更新跑完再核；我不代跑更新、不补数据，也不拿旧数据出名单。"
  ]
};

test("供数标记：命中真文案才写（含期望文件/今日日期/原退出码），未命中与exit0不写", () => {
  const tmp = 刀tmp("跑批标记-测试-");
  try {
    const 候选 = 造导入状态(path.join(tmp, "state", "京东仓退货数据-导入状态.json"), "京东仓退货-20261210.csv", "2026-12-10T03:03:56.448Z");
    const 根 = path.join(tmp, "标记根");
    const r = 写供数待续跑标记(供数失败结果, { 标记根: 根, 日期ISO: 刀日期, 候选们: [候选], 现在字符串: "2026-12-11 10:00:00" });
    assert.equal(r.态, "已写");
    const 标记 = JSON.parse(fs.readFileSync(r.路径, "utf8"));
    assert.equal(标记.原步退出码, 2);
    assert.equal(标记.今日日期, 刀日期);
    assert.deepEqual(标记.期望文件, [候选.replace(/\\/g, "/")]);
    assert.equal(标记.供数源最新.日期, "2026-12-10");
    assert.equal(标记.输出尾.length, 3);
    // 未命中别的失败 → 不写
    const 根2 = path.join(tmp, "标记根2");
    const r2 = 写供数待续跑标记({ 名: "交接跟进表", 退出码: 1, 状态: "❌", 备注: "", 输出尾: ["别处炸了"] }, { 标记根: 根2, 日期ISO: 刀日期, 候选们: [候选] });
    assert.equal(r2.态, "不写-未命中供数判据");
    assert.equal(fs.existsSync(根2), false);
    // exit0 → 不写
    const r3 = 写供数待续跑标记({ ...供数失败结果, 退出码: 0 }, { 标记根: 根2, 日期ISO: 刀日期, 候选们: [候选] });
    assert.equal(r3.态, "不写-非失败");
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

async function 造续跑环境(前缀, csv名) {
  const tmp = 刀tmp(前缀);
  const 候选路径 = path.join(tmp, "state", "京东仓退货数据-导入状态.json");
  造导入状态(候选路径, csv名, "2026-12-10T03:03:56.448Z");
  const 根 = path.join(tmp, "标记根");
  const 写 = 写供数待续跑标记(供数失败结果, { 标记根: 根, 日期ISO: 刀日期, 候选们: [候选路径] });
  assert.equal(写.态, "已写");
  return { tmp, 根, 候选路径, 标记路径: 写.路径 };
}

test("续交接：无标记→只打印「无待续跑标记」不跑步", async () => {
  const tmp = 刀tmp("跑批续跑无标记-");
  try {
    let 调用 = 0;
    const r = await 执行续交接({ 标记根: path.join(tmp, "空根"), 日期ISO: 刀日期, 跑交接步: async () => { 调用 += 1; return { 退出码: 0 }; } });
    assert.equal(r.态, "无标记");
    assert.deepEqual(r.行们, ["无待续跑标记"]);
    assert.equal(调用, 0);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("续交接：供数未到今天→只打印待供数、不跑步、不写新标记、旧标记保留", async () => {
  const env = await 造续跑环境("跑批续跑待供数-", "京东仓退货-20261210.csv");
  try {
    const 前原文 = fs.readFileSync(env.标记路径, "utf8");
    let 调用 = 0;
    const r = await 执行续交接({ 标记根: env.根, 日期ISO: 刀日期, 候选们: [env.候选路径], 跑交接步: async () => { 调用 += 1; return { 退出码: 0 }; } });
    assert.equal(r.态, "待供数");
    assert.equal(r.退出码, 0);
    assert.equal(调用, 0);
    assert.match(r.行们[0], /交接跟进待供数/);
    assert.match(r.行们[0], /不是今天 2026-12-11/);
    assert.equal(fs.readFileSync(env.标记路径, "utf8"), 前原文); // 一字节未动、不写新标记
    assert.equal(fs.readdirSync(env.根).length, 1);
  } finally { fs.rmSync(env.tmp, { recursive: true, force: true }); }
});

test("续交接：到数只跑一次，处理中标记不删、成功后删标记", async () => {
  const env = await 造续跑环境("跑批续跑成功-", "京东仓退货-20261210.csv");
  try {
    造导入状态(env.候选路径, "京东仓退货-20261211.csv", "2026-12-11T03:00:00.000Z"); // 程英供今日数到齐
    let 调用 = 0; let 跑时标记在 = null;
    const r = await 执行续交接({
      标记根: env.根, 日期ISO: 刀日期, 候选们: [env.候选路径],
      跑交接步: async () => { 调用 += 1; 跑时标记在 = fs.existsSync(env.标记路径); return { 名: "交接跟进表", 状态: "✔", 退出码: 0, 输出尾: ["勾完：成功 4"] }; }
    });
    assert.equal(r.态, "续跑成功");
    assert.equal(r.退出码, 0);
    assert.equal(调用, 1);
    assert.equal(跑时标记在, true); // 处理中不删
    assert.equal(fs.existsSync(env.标记路径), false); // 成功才删
  } finally { fs.rmSync(env.tmp, { recursive: true, force: true }); }
});

test("续交接：跑失败→保留标记并更新输出尾（不自动重试）", async () => {
  const env = await 造续跑环境("跑批续跑失败-", "京东仓退货-20261211.csv");
  try {
    let 调用 = 0;
    const r = await 执行续交接({
      标记根: env.根, 日期ISO: 刀日期, 候选们: [env.候选路径], 现在字符串: "2026-12-11 11:00:00",
      跑交接步: async () => { 调用 += 1; return { 名: "交接跟进表", 状态: "❌", 退出码: 3, 输出尾: ["勾失败：行2365 回读不一致"] }; }
    });
    assert.equal(r.态, "续跑失败保留标记");
    assert.equal(r.退出码, 1);
    assert.equal(调用, 1);
    const 标记 = JSON.parse(fs.readFileSync(env.标记路径, "utf8"));
    assert.equal(标记.原步退出码, 3);
    assert.deepEqual(标记.输出尾, ["勾失败：行2365 回读不一致"]);
    assert.equal(标记.续跑供数日期, 刀日期);
  } finally { fs.rmSync(env.tmp, { recursive: true, force: true }); }
});

function 造例行环境(前缀) {
  const tmp = 刀tmp(前缀);
  const runtime = path.join(tmp, "runtime");
  fs.mkdirSync(runtime, { recursive: true });
  fs.writeFileSync(path.join(runtime, `改单表-${刀日期数}-094419.json`), JSON.stringify({ 待处理: [{ 平台订单号: "111" }, { 平台订单号: "222" }] }), "utf8");
  const 缓存 = path.join(tmp, "群名缓存.local.json");
  fs.writeFileSync(缓存, JSON.stringify({ wrFqtuEQAAXNfoum2Ju2dHNV0Qtd7X6Q: { 名: "售前群", 来源: "人工", 记于: "2026-10-27" } }), "utf8");
  const 台账 = path.join(tmp, "发消息台账.jsonl");
  return { tmp, runtime, 缓存, 台账 };
}
const 例行基础 = (env, extra = {}) => ({ 含改单表通过: true, 日期ISO: 刀日期, 改单runtime目录: env.runtime, 群名缓存文件: env.缓存, 台账文件: env.台账, ...extra });

test("例行直发守卫：干跑/未含改单✔→不进入不发，虚拟步为null", () => {
  const env = 造例行环境("跑批例行守卫-");
  try {
    let 发送次数 = 0; let 点名次数 = 0;
    const 计数假执行器 = () => ({ status: 0, stdout: "", stderr: "" });
    const 发送假 = () => { 发送次数 += 1; return 计数假执行器(); };
    const 点名假 = () => { 点名次数 += 1; return 计数假执行器(); };
    const r1 = 执行例行直发尾段(例行基础(env, { 含改单表通过: false, 发送spawnFn: 发送假, 点名spawnFn: 点名假 }));
    assert.equal(r1.已进入, false);
    assert.equal(r1.态, "跳过-守卫不满足");
    assert.equal(例行直发虚拟步(r1), null);
    const r2 = 执行例行直发尾段(例行基础(env, { 干跑: true, 发送spawnFn: 发送假, 点名spawnFn: 点名假 }));
    assert.equal(r2.态, "跳过-干跑");
    assert.equal(发送次数, 0);
    assert.equal(点名次数, 0);
  } finally { fs.rmSync(env.tmp, { recursive: true, force: true }); }
});

test("例行直发：群名缓存不唯一→不发（精确匹配唯一才发）", () => {
  const env = 造例行环境("跑批例行群名-");
  try {
    fs.writeFileSync(env.缓存, JSON.stringify({
      wrFqtuEQAAXNfoum2Ju2dHNV0Qtd7X6Q: { 名: "售前群" },
      wrFqtuEQAA328pVY8VtQdfmDtzEEOQ: { 名: "售前群" }
    }), "utf8");
    const 缓存查 = 从群名缓存取群名(env.缓存);
    assert.equal(缓存查.群名, null);
    assert.equal(缓存查.命中数, 2);
    let 发送次数 = 0;
    const r = 执行例行直发尾段(例行基础(env, { 发送spawnFn: () => { 发送次数 += 1; return { status: 0 }; } }));
    assert.equal(r.态, "跳过-群名缓存不唯一");
    assert.equal(发送次数, 0);
    assert.equal(例行直发虚拟步(r).状态, "⏭");
  } finally { fs.rmSync(env.tmp, { recursive: true, force: true }); }
});

test("例行直发幂等：台账已有成功行含全部单号→已发跳过，不点名不发送", () => {
  const env = 造例行环境("跑批例行幂等-");
  try {
    assert.deepEqual(取改单单号集({ 待处理: [{ 平台订单号: "111" }, { 平台订单号: "222" }, { 平台订单号: "111" }] }), ["111", "222"]);
    fs.writeFileSync(env.台账, JSON.stringify({ 目标: "售前群", 退出码: 0, 理由: "全组都要知道：改单表例行点名同步新单号2单（单号集：111、222），售前群留痕", 开头: "【改单表" }) + "\n", "utf8");
    let 发送次数 = 0; let 点名次数 = 0;
    const r = 执行例行直发尾段(例行基础(env, {
      发送spawnFn: () => { 发送次数 += 1; return { status: 0 }; },
      点名spawnFn: () => { 点名次数 += 1; return { status: 0 }; }
    }));
    assert.equal(r.态, "已发跳过");
    assert.equal(发送次数, 0);
    assert.equal(点名次数, 0);
    assert.match(r.台账命中原文, /111/);
    assert.equal(例行直发虚拟步(r).状态, "⏭");
  } finally { fs.rmSync(env.tmp, { recursive: true, force: true }); }
});

function 假点名成功(runtime) {
  return (cmd, args) => {
    assert.equal(args[1], "--群点名");
    fs.writeFileSync(path.join(runtime, `点名-${刀日期数}-101010.txt`), "【改单表 · 请同步新单号】2026/12/11 10:10:10\n@张三（售前） 今天这摊归你，共 2 单：\n\n1. 京东某某店｜111\n   新单号：SF100\n   动作：去平台把新单号回传\n\n2. 抖音某某店｜222\n   新单号：SF200\n   动作：去平台把新单号回传\n", "utf8");
    fs.writeFileSync(path.join(runtime, `改单表-${刀日期数}-101010.json`), JSON.stringify({ 点名值班: { 姓名: "张三", 判定依据: "当日唯一带底色的「售前」" } }), "utf8");
    return { status: 0, stdout: "[判定] 当日唯一带底色的「售前」\n", stderr: "" };
  };
}

test("例行直发成功：假点名差集定位＋同戳判定依据＋假发送写台账回读，不传核实密码", () => {
  const env = 造例行环境("跑批例行成功-");
  try {
    let 发送参数 = null; let 发送次数 = 0;
    const r = 执行例行直发尾段(例行基础(env, {
      点名spawnFn: 假点名成功(env.runtime),
      发送spawnFn: (cmd, args) => {
        发送次数 += 1; 发送参数 = args;
        const 理由 = args[args.indexOf("--理由") + 1];
        fs.appendFileSync(env.台账, JSON.stringify({ 目标: "售前群", 退出码: 0, 理由, 开头: "【改单表" }) + "\n", "utf8");
        return { status: 0, stdout: "", stderr: "" };
      }
    }));
    assert.equal(r.态, "已发送");
    assert.equal(r.退出码, 0);
    assert.equal(发送次数, 1);
    assert.match(r.点名文件, /点名-20261211-101010\.txt$/);
    assert.equal(r.点名判定依据, "当日唯一带底色的「售前」");
    assert.match(r.台账命中原文, /111/);
    assert.match(r.台账命中原文, /222/);
    assert.equal(发送参数.includes("--核实密码"), false);
    assert.equal(发送参数[发送参数.indexOf("--群") + 1], "售前群");
    assert.match(发送参数[发送参数.indexOf("--理由") + 1], /全组都要知道/);
    assert.match(生成例行直发理由(["111", "222"]), /111、222/);
    const 虚拟 = 例行直发虚拟步(r);
    assert.equal(虚拟.状态, "✔");
    assert.equal(决定跑批退出码([虚拟], null), 0);
  } finally { fs.rmSync(env.tmp, { recursive: true, force: true }); }
});

test("例行直发发送失败：留痕不重试，虚拟步❌透传跑批退出码1", () => {
  const env = 造例行环境("跑批例行失败-");
  try {
    let 发送次数 = 0;
    const r = 执行例行直发尾段(例行基础(env, {
      点名spawnFn: 假点名成功(env.runtime),
      发送spawnFn: () => { 发送次数 += 1; return { status: 2, stdout: "", stderr: "（核实闸：需核实标记未过）" }; }
    }));
    assert.equal(r.态, "发送失败");
    assert.equal(r.退出码, 2);
    assert.equal(发送次数, 1); // 只发一次、不重试
    assert.equal(r.台账命中原文, "（台账无命中行）");
    assert.equal(r.点名判定依据, "当日唯一带底色的「售前」");
    const 虚拟 = 例行直发虚拟步(r);
    assert.equal(虚拟.状态, "❌");
    assert.equal(决定跑批退出码([{ 状态: "✔" }, 虚拟], null), 1);
  } finally { fs.rmSync(env.tmp, { recursive: true, force: true }); }
});

test("例行直发点名取不到值班人（退出码3）→不发留痕", () => {
  const env = 造例行环境("跑批例行无值班-");
  try {
    let 发送次数 = 0;
    const r = 执行例行直发尾段(例行基础(env, {
      点名spawnFn: () => ({ status: 3, stdout: "", stderr: "[停] 取不到售前今天值班人" }),
      发送spawnFn: () => { 发送次数 += 1; return { status: 0 }; }
    }));
    assert.equal(r.态, "跳过-取不到值班人");
    assert.equal(发送次数, 0);
    assert.equal(例行直发虚拟步(r).状态, "⏭");
  } finally { fs.rmSync(env.tmp, { recursive: true, force: true }); }
});

// ── 审计修复 RA（2026-12-11）：两读竞态 V3-9＋单实例锁/报告分名/原子写 V3-8 ────
test("点名正文解析：只认编号行 ｜ 后平台订单号，不认新单号/表行/无单号占位", () => {
  const 正文 = [
    "【改单表 · 请同步新单号】2026/12/11 10:10:10",
    "@张三（售前） 今天这摊归你，共 3 单：",
    "",
    "1. 抖音某某店｜6920399381461610293",
    "   新单号：SF5170463978308/SF2035935863925",
    "   动作：去平台把新单号回传",
    "   （表第840行｜2026-12-10 登记，已挂 0 天）",
    "",
    "2. 德达富氧｜E20261208195857047100055",
    "   改单原因：线上多包裹改不了，线下打单",
    "",
    "3. 某店｜无单号",
    ""
  ].join("\n");
  assert.deepEqual(从点名正文解析单号集(正文), ["6920399381461610293", "E20261208195857047100055"]);
  assert.deepEqual(从点名正文解析单号集("没有任何编号行"), []);
});

test("例行直发两读竞态：产物集≠点名文件集时理由与台账回读用点名文件集（产物集只作守卫）", () => {
  const env = 造例行环境("跑批例行两读-"); // 今日产物集 = 111、222
  try {
    let 发送参数 = null;
    const r = 执行例行直发尾段(例行基础(env, {
      点名spawnFn: (cmd, args) => {
        assert.equal(args[1], "--群点名");
        // 第二读时表已变：222 已被处理、333 新进——点名文件集 = 111、333
        fs.writeFileSync(path.join(env.runtime, `点名-${刀日期数}-111111.txt`), "【改单表 · 请同步新单号】2026/12/11 11:11:11\n@张三（售前） 今天这摊归你，共 2 单：\n\n1. 京东某某店｜111\n   新单号：SF100\n\n2. 抖音某某店｜333\n   新单号：SF200\n", "utf8");
        fs.writeFileSync(path.join(env.runtime, `改单表-${刀日期数}-111111.json`), JSON.stringify({ 点名值班: { 判定依据: "当日唯一带底色「售前」" } }), "utf8");
        return { status: 0, stdout: "", stderr: "" };
      },
      发送spawnFn: (cmd, args) => {
        发送参数 = args;
        const 理由 = args[args.indexOf("--理由") + 1];
        fs.appendFileSync(env.台账, JSON.stringify({ 目标: "售前群", 退出码: 0, 理由, 开头: "【改单表" }) + "\n", "utf8");
        return { status: 0, stdout: "", stderr: "" };
      }
    }));
    assert.equal(r.态, "已发送");
    assert.deepEqual(r.产物单号集, ["111", "222"]); // 守卫入场集
    assert.deepEqual(r.点名单号集, ["111", "333"]); // 实际发送集
    assert.match(r.理由, /单号集：111、333/);
    assert.doesNotMatch(r.理由, /222/);
    assert.match(发送参数[发送参数.indexOf("--理由") + 1], /111、333/);
    assert.match(r.台账命中原文, /333/);
    assert.doesNotMatch(r.台账命中原文, /222/);
  } finally { fs.rmSync(env.tmp, { recursive: true, force: true }); }
});

test("例行直发：点名正文解析不到订单号 → 不发留痕 fail-closed（虚拟步❌）", () => {
  const env = 造例行环境("跑批例行解析空-");
  try {
    let 发送次数 = 0;
    const r = 执行例行直发尾段(例行基础(env, {
      点名spawnFn: () => {
        fs.writeFileSync(path.join(env.runtime, `点名-${刀日期数}-121212.txt`), "【改单表 · 请同步新单号】2026/12/11 12:12:12\n1. 某店｜无单号\n   新单号：SF100\n", "utf8");
        return { status: 0, stdout: "", stderr: "" };
      },
      发送spawnFn: () => { 发送次数 += 1; return { status: 0 }; }
    }));
    assert.equal(r.态, "点名失败");
    assert.equal(r.退出码, 1);
    assert.deepEqual(r.点名单号集, []);
    assert.equal(发送次数, 0);
    assert.equal(例行直发虚拟步(r).状态, "❌");
  } finally { fs.rmSync(env.tmp, { recursive: true, force: true }); }
});

test("跑批单实例锁：已取后第二个实例被拒（pid 在跑），释锁后可再取", () => {
  const tmp = 刀tmp("跑批锁-测试-");
  try {
    const 路径 = path.join(tmp, "跑批锁.json");
    const a = 取跑批锁({ 锁路径: 路径 });
    assert.equal(a.已取, true);
    const 锁文 = JSON.parse(fs.readFileSync(路径, "utf8"));
    assert.equal(锁文.pid, process.pid);
    assert.ok(锁文.启动时刻, "锁须含启动时刻");
    const b = 取跑批锁({ 锁路径: 路径 });
    assert.equal(b.已取, false);
    assert.equal(b.旧pid, process.pid);
    assert.equal(进程在跑(process.pid), true);
    assert.equal(释跑批锁(a), true);
    assert.equal(fs.existsSync(路径), false);
    const c = 取跑批锁({ 锁路径: 路径 });
    assert.equal(c.已取, true);
    assert.equal(释跑批锁(c), true);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("跑批单实例锁：pid 已不在 → 过期接管；释锁不删已接管为别人的锁", () => {
  const tmp = 刀tmp("跑批锁过期-");
  try {
    const 路径 = path.join(tmp, "跑批锁.json");
    const 子 = spawnSync(process.execPath, ["-e", ""]);
    assert.ok(子.pid, "须拿到已退出子进程 pid");
    fs.writeFileSync(路径, JSON.stringify({ pid: 子.pid, 启动时刻: "2026-12-11T00:00:00.000Z" }) + "\n", "utf8");
    assert.equal(进程在跑(子.pid), false);
    const r = 取跑批锁({ 锁路径: 路径 });
    assert.equal(r.已取, true);
    assert.equal(r.过期接管, true);
    assert.equal(r.旧pid, 子.pid);
    assert.equal(JSON.parse(fs.readFileSync(路径, "utf8")).pid, process.pid);
    // 文件已被改成别人的锁：释锁不许删
    fs.writeFileSync(路径, JSON.stringify({ pid: 子.pid + 1, 启动时刻: "x" }) + "\n", "utf8");
    assert.equal(释跑批锁(r), false);
    assert.equal(fs.existsSync(路径), true);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("跑批 CLI 锁：活 pid 锁在时真跑与 --续交接 被拒（非0、不跑步），--干跑 豁免", () => {
  const tmp = 刀tmp("跑批锁CLI-");
  try {
    const 锁路径 = path.join(tmp, "跑批锁.json");
    fs.writeFileSync(锁路径, JSON.stringify({ pid: process.pid, 启动时刻: "2026-12-11T00:00:00.000Z" }) + "\n", "utf8");
    const 跑 = (参数们) => spawnSync(process.execPath, [path.join(__dirname, "每日巡检跑批.cjs"), ...参数们], { encoding: "utf8", env: { ...process.env, XUNJIAN_PAOBI_LOCK: 锁路径 } });
    const 被拒 = 跑(["--单步", "ERP未审核"]);
    assert.equal(被拒.status, 1);
    assert.match(`${被拒.stdout}`, new RegExp(`已有跑批在跑 pid=${process.pid}`));
    assert.doesNotMatch(`${被拒.stdout}`, /▶/);
    const 续交接被拒 = 跑(["--续交接"]);
    assert.equal(续交接被拒.status, 1);
    assert.match(`${续交接被拒.stdout}`, /已有跑批在跑 pid=/);
    const 干跑结果 = 跑(["--干跑", "--单步", "ERP未审核"]);
    assert.doesNotMatch(`${干跑结果.stdout}`, /已有跑批在跑 pid=/);
    assert.equal(干跑结果.status, 0);
    assert.equal(JSON.parse(fs.readFileSync(锁路径, "utf8")).pid, process.pid); // 活锁分毫未动
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("跑批报告分名：全量写 canonical，单步/棒/从步带范围后缀不覆写 canonical；落盘原子无残件", () => {
  const tmp = 刀tmp("跑批报告-测试-");
  try {
    assert.equal(跑批报告文件名({}, "20261211"), "跑批-20261211.json");
    assert.equal(跑批报告文件名({ 棒: "全" }, "20261211"), "跑批-20261211.json");
    assert.equal(跑批报告文件名({ 棒: "全", 单步: "ERP未审核" }, "20261211"), "跑批-20261211-单步-ERP未审核.json");
    assert.equal(跑批报告文件名({ 棒: "1" }, "20261211"), "跑批-20261211-棒1.json");
    assert.equal(跑批报告文件名({ 棒: "全", 从: "补差表" }, "20261211"), "跑批-20261211-从-补差表.json");
    const 单步路径 = 写跑批报告({ 步数: 1 }, { 棒: "全", 单步: "ERP未审核" }, { 报告根: tmp, 日串: "20261211" });
    assert.equal(fs.existsSync(path.join(tmp, "跑批-20261211.json")), false, "部分跑不许覆写 canonical");
    assert.deepEqual(JSON.parse(fs.readFileSync(单步路径, "utf8")), { 步数: 1 });
    const 全量路径 = 写跑批报告({ 步数: 16 }, { 棒: "全" }, { 报告根: tmp, 日串: "20261211" });
    assert.equal(fs.existsSync(全量路径), true);
    const 前原文 = fs.readFileSync(全量路径, "utf8");
    写跑批报告({ 步数: 1 }, { 棒: "全", 单步: "补差表" }, { 报告根: tmp, 日串: "20261211" });
    assert.equal(fs.readFileSync(全量路径, "utf8"), 前原文);
    assert.deepEqual(fs.readdirSync(tmp).filter((f) => f.includes(".tmp-")), [], "原子写不留 tmp 残件");
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test("记录证据：同路径已存在不覆写（wx，谁先落谁赢），返回已存在跳过", () => {
  const tmp = 刀tmp("记录证据-测试-");
  try {
    const 根 = path.join(tmp, "证据");
    const a = 记一条({ 编号: 3, 日期: "2026-12-04", 结果: "1 条", 证据根: 根 });
    assert.equal(a.已存在跳过, undefined);
    const b = 记一条({ 编号: 3, 日期: "2026-12-04", 结果: "999 条", 证据根: 根 });
    assert.equal(b.已存在跳过, true);
    assert.equal(b.路径, a.路径);
    assert.equal(JSON.parse(fs.readFileSync(a.路径, "utf8")).结果, "1 条");
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
