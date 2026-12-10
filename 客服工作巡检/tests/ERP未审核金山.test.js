// issue #932：3 号 ERP 未审核改读金山文档《ERP 未审核》。
// 盯五件事：①矩阵→快照映射（别名列、表头行、数据行计数可复算）；
//   ②漏处理判定二选一：文档「漏处理」列优先，没有列才用现行口径算（电商＋支付<今天＋已知例外排除）；
//   ③空表/无表头直抛错不产快照（读不到≠0 条），有表头 0 数据行＝真 0 条；
//   ④快照接进项详情：单列表一表、漏处理标红、无分组头、计数文、来源注带金山；
//   ⑤重跑命令 3 号登记金山读取器（F5/F6/F11 都走它），不再登记 ERP 浏览器抓取脚本。
// 跑：node --test 客服工作巡检/tests/ERP未审核金山.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const 临时根 = fs.mkdtempSync(path.join(os.tmpdir(), "ERP金山-备注-"));
process.env.XUNJIAN_RECORDS = 临时根;

const 金山 = require("../tui/金山ERP未审核");
const 项详情 = require("../tui/项详情");
const 重跑命令 = require("../tui/重跑命令");
const { 造明细页 } = require("../tui/明细TUI");
const { 状态色 } = require("../tui/颜色");

const 去色 = (文本) => String(文本).replace(/\x1b\[[0-9;]*m/g, "");
const 今天紧凑 = () => new Date().toLocaleDateString("sv-SE").replace(/-/g, "");
const 读取时间 = new Date(2026, 11, 10, 12, 0, 0); // 今天按 2026-12-10 算（与夹具支付日期对齐）

// 手工计数口径（写死期望，测试里复算）:
//  6 数据行 = SO1(有赞,12-09,漏1天) + SO2(京东,12-10今天付) + SO3(阿里巴巴,非电商)
//           + SO4(天猫,12-08,漏2天) + SO5(拼多多,无支付时间) + SO6(有赞,12-08,但已知例外)
//  电商 5（SO3 非电商）; 漏处理 2（SO1/SO4); 今天支付 1（SO2); 无支付时间 1（SO5); 已知例外 1（SO6)
function 夹具矩阵() {
  return [
    ["单号", "平台", "店铺", "支付时间", "金额", "平台单号"],
    ["SO1", "有赞微商城", "德达富氧", "2026-12-09 09:07", "1499.0", "E20261209090719015200109"],
    ["SO2", "京东", "德达官方旗舰店", "2026-12-10 09:16", "598.0", "3708467013404694"],
    ["SO3", "阿里巴巴", "deda9999", "2026-08-18 18:50", "0.0", "5127690025650000720-B"],
    ["SO4", "天猫", "店B", "2026-12-08 15:26", "99", "3317229552023000564"],
    ["SO5", "拼多多", "店C", "", "10", ""],
    ["SO6", "有赞微商城", "德达富氧", "2026-12-08 15:26", "1499.0", "E20261208152641095604203"],
    ["", "", "", "", "", ""], // 全空行不算数据行
  ];
}
const 例外表 = new Map([["E20261208152641095604203", "业务已说不用审核（夹具）"]]);

test("#932 无漏处理列：按现行口径计算，计数逐项可复算", () => {
  const 快照 = 金山.分析矩阵(夹具矩阵(), { 读取时间, 已知例外表: 例外表 });
  assert.equal(快照.列表总数, 6, "数据行=手工数的 6（全空尾行不计）");
  assert.equal(快照.电商行数, 5);
  assert.equal(快照.非电商行数, 1);
  assert.equal(快照.待处理.length, 2);
  assert.deepEqual(
    快照.全部未审核.filter((r) => r.漏处理).map((r) => r.单号),
    ["SO1", "SO4"],
  );
  assert.equal(快照.全部未审核[0].原因, "已付款未审核·1天");
  assert.equal(快照.全部未审核[3].原因, "已付款未审核·2天");
  assert.equal(快照.今天支付.length, 1);
  assert.equal(快照.今天支付[0].单号, "SO2");
  assert.equal(快照.无支付时间.length, 1);
  assert.equal(快照.已知例外.length, 1);
  assert.equal(快照.已知例外[0].单号, "SO6");
  assert.equal(快照.全部未审核[5].漏处理, false, "已知例外不标漏处理");
  assert.deepEqual(快照.统计, { 抓到: 6, 待处理: 2, 漏处理: 2 });
  assert.match(快照.金山读取.漏处理判定, /本机按口径计算/);
  assert.equal(快照.金山读取.列映射.平台单号, "平台单号");
  assert.equal(快照.金山读取.列映射.漏处理, null, "没列就写 null，不编造金山列");
  assert.equal(快照.表, "《ERP 未审核》子表「工作表1」");
  assert.match(快照.数据源.链接, /cmu9WVT7NXtK/);
});

test("#932 有文档漏处理列：用文档原值，今天支付的也能标漏（文档判定优先，不重算）", () => {
  const 矩阵 = [
    ["平台", "店铺名称", "付款时间", "金额", "平台订单号", "漏处理", "原因"],
    ["京东", "店A", "2026-12-10 09:16", "598", "3708", "是", "文档说要处理"],
    ["天猫", "店B", "2026-12-01 09:16", "10", "3317", "", ""],
  ];
  const 快照 = 金山.分析矩阵(矩阵, { 读取时间, 已知例外表: new Map() });
  assert.equal(快照.列表总数, 2);
  assert.equal(快照.全部未审核[0].漏处理, true, "文档标「是」优先于今天支付口径");
  assert.equal(快照.全部未审核[0].原因, "文档说要处理");
  assert.equal(快照.全部未审核[0].平台单号, "3708", "别名「平台订单号」认到平台单号");
  assert.equal(快照.全部未审核[1].漏处理, false, "文档空＝否，不按口径翻案");
  assert.equal(快照.金山读取.漏处理判定, "金山列「漏处理」原文（是类＝是）");
  assert.equal(快照.金山读取.列映射.店铺, "店铺名称");
  assert.equal(快照.金山读取.列映射.支付时间, "付款时间");
});

test("#932 空表/无表头直抛错；有表头 0 数据行＝真 0 条快照", () => {
  assert.throws(
    () => 金山.分析矩阵([[]], { 读取时间 }),
    /读到 0 行数据/,
    "2026-12-10 实读金山文档就是 [[]] 一行空白——必须在这一步失败，不产 0 条快照",
  );
  assert.throws(
    () => 金山.分析矩阵([["随便", "写写"], ["甲", "乙"]], { 读取时间 }),
    /没找到表头/,
  );
  const 空单 = 金山.分析矩阵([["单号", "平台", "支付时间", "平台单号"]], { 读取时间 });
  assert.equal(空单.列表总数, 0, "有表头没数据行是真 0 条，与读不到分开");
  assert.equal(空单.全部未审核.length, 0);
});

test("#932 表头可在前几行（空行/说明行之后）且Excel序列号支付时间能算天数", () => {
  const 矩阵 = [
    ["", "", ""],
    ["说明：本表是夹具", "", ""],
    ["单号", "平台", "支付时间", "平台单号"],
    // 2026-12-09 的 Excel 序列号 = 距 1899-12-30 的天数（夹具里算死：46365）
    ["SO9", "天猫", 46365, "3317"],
  ];
  const 快照 = 金山.分析矩阵(矩阵, { 读取时间, 已知例外表: new Map() });
  assert.equal(快照.金山读取.表头行, 3);
  assert.equal(快照.全部未审核.length, 1);
  assert.equal(快照.全部未审核[0].漏处理, true);
  assert.equal(快照.全部未审核[0].支付时间.slice(0, 10), "2026-12-09");
});

test("#932 快照进项详情：只有一张表、漏处理标红、无分组头、计数与来源注带金山", () => {
  const 目录 = fs.mkdtempSync(path.join(os.tmpdir(), "ERP金山-快照-"));
  const 快照 = 金山.分析矩阵(夹具矩阵(), { 读取时间, 已知例外表: 例外表 });
  fs.writeFileSync(
    path.join(目录, `未审核金山-${今天紧凑()}-120000.json`),
    JSON.stringify(快照),
  );
  const 原 = 项详情.来源表["3"].目录;
  项详情.来源表["3"].目录 = 目录;
  try {
    const 数 = 项详情.取详情(3);
    assert.equal(数.段们.length, 1, "必须只有一张全量表");
    assert.equal(数.段们[0].标题, "", "不渲染分组头（无待处理专区）");
    assert.equal(数.段们[0].行们.length, 6, "页面 6 行与金山数据行 6 对上");
    assert.deepEqual(数.段们[0].行色们, [
      状态色.失败, 状态色.未做, 状态色.未做, 状态色.失败, 状态色.未做, 状态色.未做,
    ]);
    assert.equal(数.计数文, "共 6 条 · 漏处理 2 条（非电商1/今天支付1/已知例外1）");
    assert.match(数.来源注, /金山|ERP 未审核/, 数.来源注);
    const 页 = 造明细页({ 标题: 数.标题, 取数据: () => 数 });
    const 全 = 去色(页.render({ columns: 170, contentHeight: 45, 选中: 0 }).join("\n"));
    assert.doesNotMatch(全, /──\s*(待处理|全量)/, "页面不得出现待处理/全量分组头");
    assert.match(全, /已付款未审核·1天/);
    // 漏处理行只出现一次（专区重复行已去掉）：表格行 1 次 + 底部「选中 <单号>」提示 1 次 = 2；
    //   若还留待处理专区会是第 3 次（专区行＋全量行＋选中提示）。
    assert.equal((全.match(/E20261209090719015200109/g) || []).length, 2, "漏处理单不得在专区+全量重复出现");
  } finally {
    项详情.来源表["3"].目录 = 原;
    fs.rmSync(目录, { recursive: true, force: true });
  }
});

test("#932 重跑命令 3 号登记金山读取器，不再跑霍青桐 ERP 抓取脚本", () => {
  const 命令 = 重跑命令.取命令(3);
  assert.ok(命令, "3 号必须登记重跑命令（F5/F6/F11 靠它拉金山）");
  assert.match(命令.脚本, /金山ERP未审核\.js$/);
  assert.doesNotMatch(命令.脚本, /检查未审核\.cjs/, "ERP 浏览器抓取脚本退出本页命令表");
  assert.equal(重跑命令.脚本问题(3), "", "金山读取器脚本必须存在");
  assert.deepEqual(重跑命令.违规开关(), []);
});

test("#932 今天没有金山快照：说明直指金山重读，不出现 0 条假象", () => {
  const 目录 = fs.mkdtempSync(path.join(os.tmpdir(), "ERP金山-空-"));
  const 原 = 项详情.来源表["3"].目录;
  项详情.来源表["3"].目录 = 目录;
  try {
    const 数 = 项详情.取详情(3);
    assert.equal(数.行们.length, 0);
    assert.match(数.说明, /金山《ERP 未审核》/);
    assert.match(数.说明, /F5\/F6 .*重读金山/);
    const 页 = 造明细页({ 标题: 数.标题, 取数据: () => 数 });
    const 全 = 去色(页.render({ columns: 150, contentHeight: 40, 选中: 0 }).join("\n"));
    assert.doesNotMatch(全, /共 0 条|全量 0 条|待处理 0 条/);
  } finally {
    项详情.来源表["3"].目录 = 原;
    fs.rmSync(目录, { recursive: true, force: true });
  }
});

// ── 2026-12-10 老板令删 ERP 详情页：首页只留主管待办数字，进项 3 不再有详情界面 ──
function 写金山夹具快照(内容) {
  const 目录 = fs.mkdtempSync(path.join(os.tmpdir(), "ERP金山-首页-"));
  fs.writeFileSync(path.join(目录, `未审核金山-${今天紧凑()}-120000.json`), JSON.stringify(内容));
  const 原 = 项详情.来源表["3"].目录;
  项详情.来源表["3"].目录 = 目录;
  return {
    目录,
    收() {
      项详情.来源表["3"].目录 = 原;
      fs.rmSync(目录, { recursive: true, force: true });
    },
  };
}

test("删ERP详情页：首页项3的主管待办＝金山快照漏处理数（结构化需人工数），手工完成优先于数字", () => {
  const 进度 = require("../tui/进度");
  const 总看板TUI = require("../tui/总巡检TUI");
  // 夹具快照漏处理 2 条（SO1/SO4），与上方手工计数同一份期望。
  const 夹具 = 写金山夹具快照(金山.分析矩阵(夹具矩阵(), { 读取时间, 已知例外表: 例外表 }));
  try {
    进度.清缓存();
    const 进度值 = 进度.取进度(3);
    assert.equal(进度值.需人工数, 2, "主管待办必须结构化等于快照漏处理数，不靠文案正则抠待处理");
    assert.match(进度值.说明, /漏处理 2 条/);
    const 格 = 总看板TUI.待办格({ 编号: 3, 名: "ERP 未审核", 完: true }, 进度值, 进度值.文);
    assert.equal(格.文, "2");
    assert.equal(格.色, 状态色.待办);
    // F8 人工标完成后不能还显示数字（#882）：手工标记压过需人工数。
    const 手工格 = 总看板TUI.待办格({ 编号: 3, 名: "ERP 未审核", 完: true, 手工: { 标于: "12:00" } }, 进度值, 进度值.文);
    assert.match(手工格.文, /^●/, `手工完成后待办格应显示人工完成，实际 ${手工格.文}`);
  } finally {
    夹具.收();
    进度.清缓存();
  }
  // 没有全量镜像的快照：退快照自带统计.漏处理，仍不拿待处理条数冒充。
  const 只有统计 = 写金山夹具快照({
    检查时间: "2026/12/10 12:00:00",
    列表总数: 5,
    电商行数: 4,
    待处理: [{ 单号: "A" }, { 单号: "B" }, { 单号: "C" }],
    统计: { 抓到: 5, 待处理: 3, 漏处理: 3 },
  });
  try {
    进度.清缓存();
    assert.equal(进度.取进度(3).需人工数, 3);
  } finally {
    只有统计.收();
    进度.清缓存();
  }
});

test("删ERP详情页：首页回车/F4/数字键选3号都不进详情，只给金山表提示；抽其它项F4仍弹明细弹窗", () => {
  const 总看板TUI = require("../tui/总巡检TUI");
  const { 读总览 } = require("../tui/读巡检单");
  const 页 = 总看板TUI.造清单页();
  const 造app = (编号) => {
    const 总览 = 读总览();
    return {
      总览,
      选中: 总览.明细.findIndex((x) => x.编号 === 编号),
      提示: "",
      弹窗: null,
      详情: null,
      columns: 160,
      contentHeight: 46,
      requestRender() {},
    };
  };
  const 金山提示 = /ERP 明细看金山表《ERP 未审核》 https:\/\/www\.kdocs\.cn\/l\/cmu9WVT7NXtK/;

  let app = 造app(3);
  页.handleKey("enter", app);
  assert.equal(app.详情, null, "回车项3不许再进ERP详情页");
  assert.match(app.提示, 金山提示);

  app = 造app(3);
  页.handleKey("f4", app);
  assert.equal(app.弹窗, null, "F4项3不许再弹明细弹窗");
  assert.equal(app.详情, null);
  assert.match(app.提示, 金山提示);

  app = 造app(3);
  const 项3序 = app.选中;
  app.选中 = 0;
  页.handleKey(总看板TUI.项按键(项3序), app);
  assert.equal(app.选中, 项3序, "数字快捷键仍应跳到项3");
  assert.equal(app.详情, null, "数字键跳项3不许进详情页");
  assert.match(app.提示, 金山提示);

  // 2026-12-10 删17棒后编号 17 的详情页也已删（见 删17详情页.test.js），
  //   总看板已无「进订单级详情页」的项：抽查回归改用有界面项的 F4 明细弹窗
  //   （不走回车起窗，避免测试真拉窗），证明短路只认已删六项、没误伤其它项明细弹窗。
  //   2026-12-10 删13棒后样本 13 也已删（见 删13详情页.test.js），样本改 12 号。
  app = 造app(12);
  页.handleKey("f4", app);
  assert.ok(app.弹窗, "抽查其它项（12）F4 仍应弹明细弹窗");
  assert.equal(app.弹窗.种, "明细");
  assert.equal(app.详情, null);
});

test("删ERP详情页：首页渲染含项3行与待办数字2，选中状态区指金山表、不再写回车进明细", () => {
  const 进度 = require("../tui/进度");
  const 总看板TUI = require("../tui/总巡检TUI");
  const { 读总览 } = require("../tui/读巡检单");
  const 夹具 = 写金山夹具快照(金山.分析矩阵(夹具矩阵(), { 读取时间, 已知例外表: 例外表 }));
  try {
    进度.清缓存();
    const 总览 = 读总览();
    const app = {
      columns: 170,
      rows: 60,
      contentHeight: 60,
      选中: 总览.明细.findIndex((x) => x.编号 === 3),
      提示: "",
      相位: 0,
      总览,
      requestRender() {},
    };
    const 帧 = 去色(总看板TUI.造清单页().render(app).join("\n"));
    assert.match(帧, /ERP 未审核[^\n]*│\s*2\s*│/, "项3行右侧主管待办格应是漏处理数2");
    assert.match(帧, /ERP 明细看金山表《ERP 未审核》 https:\/\/www\.kdocs\.cn\/l\/cmu9WVT7NXtK/);
    assert.doesNotMatch(帧, /回车 → ERP 未审核（明细在里面）/);
    assert.match(帧, /漏处理 2 条/, "选中项3时底部进度说明应写明漏处理数来源");
  } finally {
    夹具.收();
    进度.清缓存();
  }
});

// ── 2026-12-10 老板两连最终令（v4）：L 列「安排谁去处理了」已砍——别名表与行对象都不再含该字段；
//   迁移期现表仍是 12 列（L 列头/值尚在）时，多出的 L 列被忽略，计数与 11 列完全一致 ──
test("v4砍L列：12列迁移矩阵L列被忽略、行对象不再含该字段、计数与11列一致", () => {
  // 复用上方手工计数夹具（6 行/电商5/漏处理2/今天支付1/已知例外1），只在末尾加旧 L 列「安排谁去处理了」及残留值。
  const 安排 = { SO1: "张三", SO4: "李四" };
  const 矩阵12 = 夹具矩阵().map((行, i) =>
    i === 0 ? [...行, "安排谁去处理了"] : [...行, 安排[行[0]] || "旧值残留"],
  );
  const 快照12 = 金山.分析矩阵(矩阵12, { 读取时间, 已知例外表: 例外表 });
  assert.equal(Object.prototype.hasOwnProperty.call(快照12.金山读取.列映射, "安排谁去处理了"), false, "别名表已删该字段，列映射不再有输出");
  assert.ok(快照12.全部未审核.every((r) => !Object.prototype.hasOwnProperty.call(r, "安排谁去处理了")), "全部行对象不再含该字段（L 残留值不透传）");
  assert.ok(快照12.待处理.every((r) => !Object.prototype.hasOwnProperty.call(r, "安排谁去处理了")), "待处理行同样不含该字段");
  // 计数口径一律不变：与无此列夹具逐项相同（手工数见文件头），多出的 L 列不影响行数/判定。
  assert.equal(快照12.列表总数, 6);
  assert.equal(快照12.电商行数, 5);
  assert.equal(快照12.非电商行数, 1);
  assert.deepEqual(快照12.待处理.map((r) => r.单号), ["SO1", "SO4"]);
  assert.deepEqual(快照12.统计, { 抓到: 6, 待处理: 2, 漏处理: 2 });
  assert.equal(快照12.今天支付.length, 1);
  assert.equal(快照12.已知例外.length, 1);

  // 纯 11 列（v4 写后）同样无该字段、计数相同：迁移前后读方结果一致。
  const 快照11 = 金山.分析矩阵(夹具矩阵(), { 读取时间, 已知例外表: 例外表 });
  assert.ok(快照11.全部未审核.every((r) => !Object.prototype.hasOwnProperty.call(r, "安排谁去处理了")));
  assert.deepEqual(快照11.统计, { 抓到: 6, 待处理: 2, 漏处理: 2 });
  assert.deepEqual(快照11.待处理.map((r) => r.单号), ["SO1", "SO4"]);
});
