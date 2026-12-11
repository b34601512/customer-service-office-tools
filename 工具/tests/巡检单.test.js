// 巡检单「可核验」三件的测试：机器核验（--查）／单子防呆（少项不确认要拦）／真单子不留空档。
// 跑：node --test 工具/tests/巡检单.test.js
//
// 为什么写这些：这套东西的价值全在「不给过」——少项能过、名单能悄悄删、产物字段能随便填，
// 那就是又一个「照文档做」的摆设。所以每一处都反向断言一遍。
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const 脚本 = path.join(__dirname, "..", "巡检单.cjs");
const 工具 = require(脚本);

/** 临时工作区：单子文件 + 记录目录都指到这里，绝不碰仓库里的真记录 */
function 造环境(单子) {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "巡检单-test-"));
  const 单子文件 = path.join(根, "巡检单.json");
  const 记录目录 = path.join(根, "记录");
  fs.mkdirSync(记录目录, { recursive: true });
  fs.writeFileSync(单子文件, JSON.stringify(单子, null, 2), "utf8");
  return {
    根,
    单子文件,
    记录目录,
    指纹文件: path.join(记录目录, "单子指纹.json"),
    写单子(新单子) {
      fs.writeFileSync(单子文件, JSON.stringify(新单子, null, 2), "utf8");
    },
    读指纹() {
      return fs.existsSync(this.指纹文件) ? JSON.parse(fs.readFileSync(this.指纹文件, "utf8")) : null;
    },
    跑(参数们 = []) {
      const r = spawnSync(process.execPath, [脚本, ...参数们], {
        encoding: "utf8",
        env: { ...process.env, XUNJIAN_MAP: 单子文件, XUNJIAN_RECORDS: 记录目录 },
      });
      return { 码: r.status, 出: `${r.stdout || ""}${r.stderr || ""}` };
    },
  };
}

function 两项(名们 = ["甲", "乙"]) {
  return {
    棒: [{ 棒: 1, 负责人: "测试", 岗: "测", 项: 名们.map((名, i) => ({ 编号: i + 1, 名 })) }],
  };
}

test("展开占位：{日期} 给文件名、{日期-} 给正文/时间戳", () => {
  assert.equal(工具.展开占位("同步留档-{日期}.jsonl", "2026-12-01"), "同步留档-20261201.jsonl");
  assert.equal(工具.展开占位("未完结-{日期-}*", "2026-12-01"), "未完结-2026-12-01*");
  assert.equal(工具.展开占位("没有占位", "2026-12-01"), "没有占位");
});

test("找文件们：精确路径、* 通配、目录都存在才算命中", () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "巡检单-fs-"));
  fs.writeFileSync(path.join(根, "售后问题待跟进-未完结-20261201-091700.json"), "{}");
  fs.writeFileSync(path.join(根, "售后问题待跟进-未完结-20261130-091700.json"), "{}");
  fs.mkdirSync(path.join(根, "20261201"));

  assert.equal(工具.找文件们(path.join(根, "20261201"), "2026-12-01", 根).length, 1, "目录存在算命中");
  const 命中 = 工具.找文件们(path.join(根, "售后问题待跟进-未完结-{日期}*.json"), "2026-12-01", 根);
  assert.equal(命中.length, 1, "只命中今天那份，不许把昨天顶上来");
  assert.ok(命中[0].includes("20261201"));
  assert.equal(工具.找文件们(path.join(根, "没这个-{日期}.json"), "2026-12-01", 根).length, 0);
});

test("算指纹/比较指纹：少项、改名、新增都能认出来", () => {
  const 前 = 工具.算指纹(工具.项清单(两项(["甲", "乙"])));
  const 后 = 工具.算指纹(工具.项清单(两项(["甲", "乙改"])));
  assert.equal(前.项数, 2);

  const 改名 = 工具.比较指纹(前, 后);
  assert.equal(改名.少.length, 0);
  assert.deepEqual(改名.改, [{ 编号: 2, 前: "乙", 后: "乙改" }]);

  const 少 = 工具.比较指纹(前, 工具.算指纹(工具.项清单(两项(["甲"]))));
  assert.deepEqual(少.少.map((x) => x.编号), [2]);
  assert.equal(少.项数前, 2);
  assert.equal(少.项数后, 1);

  const 多 = 工具.比较指纹(前, 工具.算指纹(工具.项清单(两项(["甲", "乙", "丙"]))));
  assert.deepEqual(多.新.map((x) => x.编号), [3]);
  assert.equal(多.少.length + 多.改.length, 0);
});

test("数群发：只算今天、只算成功的、UTC 要换成本地日", () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "巡检单-outbox-"));
  const 文件 = path.join(根, "outbox.jsonl");
  const 今天 = 工具.本地日();
  const 现在 = new Date().toISOString();
  const 昨天 = new Date(Date.now() - 26 * 3600 * 1000).toISOString();
  fs.writeFileSync(
    文件,
    [
      JSON.stringify({ at: 现在, 目标名: "售后群", 成功: true }),
      JSON.stringify({ at: 现在, 目标名: "售前群", 成功: false }), // 发失败的不算已提醒
      JSON.stringify({ at: 昨天, 目标名: "售前群", 成功: true }), // 昨天的不能顶今天的数
      "这不是 json",
    ].join("\n"),
    "utf8"
  );
  const 数 = 工具.数群发(今天, ["售后群", "售前群"], 文件);
  assert.equal(数.get("售后群").length, 1);
  assert.equal(数.get("售前群").length, 0);
});

test("核项：有产物就真核（✔/☐），没产物只能算口供（○）", () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "巡检单-核-"));
  const 今天文件 = path.join(根, `留档-${工具.本地日().replace(/-/g, "")}.jsonl`);
  fs.writeFileSync(今天文件, "{}", "utf8");
  const 日 = 工具.本地日();
  const 上下文 = (状态 = { 日, 项: {} }) => ({ 日, 状态, 进程错误: "", 取进程: () => [] });

  const 过项 = 工具.核项({ 编号: 1, 名: "有留档", 产物: { 文件: 今天文件 } }, 上下文());
  assert.equal(过项.态, "✔");
  assert.match(过项.证据, /存在/);

  const 没留档 = 工具.核项({ 编号: 2, 名: "没留档", 产物: { 文件: path.join(根, "没这个.json") } }, 上下文());
  assert.equal(没留档.态, "☐");
  assert.match(没留档.证据, /不存在/);

  // 人勾了但机器核不到 → 仍是 ☐，并把「口供不算证据」摊在证据行里（这次漏四笔的病根就在这）
  const 勾了但没产物 = 上下文({ 日, 项: { 2: { 完: true, 时: "09:00" } } });
  const 顶不上 = 工具.核项({ 编号: 2, 名: "没留档", 产物: { 文件: path.join(根, "没这个.json") } }, 勾了但没产物);
  assert.equal(顶不上.态, "☐");
  assert.match(顶不上.证据, /口供不算证据/);

  // 没有产物字段的项：勾了＝只有口供 ○；没勾＝未跑 ☐
  const 三号也勾了 = 上下文({ 日, 项: { 3: { 完: true, 时: "09:00" } } });
  assert.equal(工具.核项({ 编号: 3, 名: "靠人核", 靠人核: "看回执" }, 三号也勾了).态, "○");
  assert.equal(工具.核项({ 编号: 3, 名: "靠人核", 靠人核: "看回执" }, 上下文()).态, "☐");
});

test("退出码类：今天没记码就不算过，记了非 0 也不算过", () => {
  const 日 = 工具.本地日();
  const 项 = { 编号: 7, 名: "体检", 产物: { 退出码: "node 工具/登录态体检.cjs" } };
  const 上下文 = (状态) => ({ 日, 状态, 进程错误: "", 取进程: () => [] });

  assert.equal(工具.核项(项, 上下文({ 日, 项: {} })).态, "☐");
  assert.equal(工具.核项(项, 上下文({ 日, 项: { 7: { 完: true, 时: "09:00", 退出码: 4 } } })).态, "☐");
  const 过 = 工具.核项(项, 上下文({ 日, 项: { 7: { 完: true, 时: "09:00", 退出码: 0 } } }));
  assert.equal(过.态, "✔");
  assert.match(过.证据, /退出码 0/);
});

test("防呆：少一项不 --确认改单 → 退出码非 0，且不算过指纹", () => {
  const 环 = 造环境(两项());
  const 首跑 = 环.跑(["--查"]);
  assert.equal(首跑.码, 2, "首跑只是把指纹登记上，项都没勾所以是「有 ☐」的 2");
  assert.match(首跑.出, /首次登记单子指纹：2 项/);
  const 旧图 = 环.读指纹();
  assert.equal(旧图.项数, 2);

  环.写单子(两项(["甲"])); // 悄悄删掉「乙」——11-25 把发票项删成「留档不跑」就是这一类
  const 被拦 = 环.跑(["--查"]);
  assert.equal(被拦.码, 1, "少项没确认必须是 1（拦下，不继续核）");
  assert.match(被拦.出, /上次 2 项 → 现在 1 项/);
  assert.match(被拦.出, /少了（1）/);
  assert.match(被拦.出, /--确认改单/);
  assert.equal(环.读指纹().项数, 2, "被拦下时不许偷偷更新指纹");

  const 确认 = 环.跑(["--查", "--确认改单"]);
  assert.notEqual(确认.码, 1, "确认后不该再被拦");
  assert.match(确认.出, /已确认改单：2 项 → 1 项/);
  assert.equal(环.读指纹().项数, 1);
});

test("防呆：改名也要确认（名字被改小/改偏，等于把验收判据改了）", () => {
  const 环 = 造环境(两项());
  环.跑(["--查"]);
  环.写单子(两项(["甲", "乙（留档不跑）"]));
  const 被拦 = 环.跑(["--查"]);
  assert.equal(被拦.码, 1);
  assert.match(被拦.出, /改名（1）/);
  assert.match(被拦.出, /乙」→「乙（留档不跑）/);
});

test("防呆：只新增项不拦（加防漏项是好事），指纹自动跟上", () => {
  const 环 = 造环境(两项());
  环.跑(["--查"]);
  环.写单子(两项(["甲", "乙", "丙"]));
  const r = 环.跑(["--查"]);
  assert.notEqual(r.码, 1);
  assert.match(r.出, /只有新增项/);
  assert.equal(环.读指纹().项数, 3);
});

test("真单子：每一项都得有产物或靠人核，产物只认四种写法", () => {
  const 单子 = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "巡检单.json"), "utf8"));
  const 项们 = 工具.项清单(单子);
  assert.ok(项们.length >= 13, "老板 13 项一项都不许少");
  for (const 项 of 项们) {
    assert.ok(项.名 && String(项.名).trim(), `第 ${项.编号} 项没有名字`);
    assert.ok(项.产物 || 项.靠人核, `第 ${项.编号}「${项.名}」既没产物也没写靠人核——机器核不到、人也说不清该核什么`);
    if (项.产物) {
      const 种类 = Object.keys(项.产物).filter((k) => ["进程", "文件", "退出码", "群发"].includes(k));
      assert.equal(种类.length, 1, `第 ${项.编号} 的产物要三选一（进程/文件/退出码，群发单列），现在是 ${JSON.stringify(项.产物)}`);
    }
  }
  // 2026-12-01 漏的那四笔里，两笔必须已在单子上
  const 名单 = 项们.map((x) => x.名).join("|");
  // 2026-12-01 全公司工号前缀改名（commit d380c3d70）后项名变成「客服超时督办（TUI＋后台）」，
  //   断言还卡着「1号 」前缀就会一直红。认项目本身，不认历史前缀。
  assert.match(名单, /客服超时督办/);
  assert.match(名单, /客服提醒/);
  // 项名也随改名/合并变过（原「发票巡检」现叫「发票自动化」），认职责不认旧名字。
  assert.match(名单, /发票(巡检|自动化)/);
  // #13 产物须是日期文件模板（md/json 双备选，同 #6 数组先例），不许挂常驻目录——目录在即 ✔ 是假绿（V1-2/V2-1）
  const 十三 = 项们.find((x) => x.编号 === 13);
  assert.ok(十三, "第 13 项须在单子上");
  const 文件们13 = [].concat(十三.产物.文件);
  assert.ok(文件们13.length >= 2, "#13 产物须 md/json 双备选");
  assert.ok(文件们13.every((f) => f.includes("{日期-}")), "#13 产物须带 {日期-} 占位，不许是常驻目录");
  assert.ok(文件们13.some((f) => f.endsWith(".md")) && 文件们13.some((f) => f.endsWith(".json")), "#13 产物须含 .md 与 .json 两条");
  // #957（2026-12-11 老板令：补差表不发消息，只在总览标数量）：第 4 项验收只认总览数量，
  //   产物须声明从证据读「待处理数」显示；数量字段只是显示配置，不算第二种产物写法（种类仍只认文件那一种）。
  const 四 = 项们.find((x) => x.编号 === 4);
  assert.ok(四, "第 4 项须在单子上");
  assert.equal(四.验收, "总览显示待处理数量");
  assert.equal(四.产物.数量字段, "待处理数");
});

test("核项 #957 补差表：证据 json 的待处理数拼进证据行（总览显示「待处理 N 条」）", () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "巡检单-957-"));
  try {
    const 证据 = path.join(根, "04-补差表.json");
    const 日 = 工具.本地日();
    const 项 = { 编号: 4, 名: "补差表", 验收: "总览显示待处理数量", 产物: { 文件: 证据, 数量字段: "待处理数" } };
    const 上下文 = { 日, 状态: { 日, 项: {} }, 进程错误: "", 取进程: () => [] };

    fs.writeFileSync(证据, JSON.stringify({ 待处理数: 2, 待处理: [{ 行号: 509 }, { 行号: 507 }] }), "utf8");
    const 有数 = 工具.核项(项, 上下文);
    assert.equal(有数.态, "✔");
    assert.match(有数.证据, /待处理 2 条/, "证据行必须带总览要显示的原文「待处理 2 条」");

    fs.writeFileSync(证据, JSON.stringify({}), "utf8");
    const 没数 = 工具.核项(项, 上下文);
    assert.equal(没数.态, "✔", "数量读不到只如实写，不许把文件在的项判成未跑");
    assert.match(没数.证据, /待处理数读不到/);
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("核项 #13 口径：目录在但无今日检查文件 → ☐；今日文件在 → ✔", () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "巡检单-13-"));
  try {
    const 目录 = path.join(根, "每日平台检查");
    fs.mkdirSync(目录, { recursive: true });
    const 日 = 工具.本地日();
    const 昨 = new Date(Date.now() - 86400000);
    const 昨ISO = `${昨.getFullYear()}-${String(昨.getMonth() + 1).padStart(2, "0")}-${String(昨.getDate()).padStart(2, "0")}`;
    fs.writeFileSync(path.join(目录, `检查-${昨ISO}.md`), "# 昨天检查\n", "utf8");
    const 项 = { 编号: 13, 名: "后台售后漏处理", 产物: { 文件: [path.join(目录, "检查-{日期-}.md"), path.join(目录, "检查-{日期-}.json")] } };
    const 上下文 = { 日, 状态: { 日, 项: {} }, 进程错误: "", 取进程: () => [] };
    const 没今日 = 工具.核项(项, 上下文);
    assert.equal(没今日.态, "☐", "常驻目录＋昨日文件不许判 ✔");
    assert.match(没今日.证据, /不存在/);
    fs.writeFileSync(path.join(目录, `检查-${日}.json`), "{}\n", "utf8");
    assert.equal(工具.核项(项, 上下文).态, "✔", "今日 .json 备选命中也算今日检查文件存在");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("原子写文件：写完即完整可读、覆盖生效、同目录不留 tmp 残件", () => {
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "巡检单-原子-"));
  try {
    const p = path.join(根, "状态.json");
    工具.原子写文件(p, "{\"a\":1}\n");
    assert.equal(fs.readFileSync(p, "utf8"), "{\"a\":1}\n");
    工具.原子写文件(p, "{\"a\":2}\n");
    assert.equal(JSON.parse(fs.readFileSync(p, "utf8")).a, 2);
    assert.deepEqual(fs.readdirSync(根).filter((f) => f.includes(".tmp-")), [], "不留临时文件残件");
  } finally {
    fs.rmSync(根, { recursive: true, force: true });
  }
});
