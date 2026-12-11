// 2026-12-10 老板令删镜像详情页（编号 4 补差 / 5 改单 / 6 交接，同 ERP 3 号同规格）：
//   明细只看金山表，首页只留「客服主管待办」数字。
// 盯四件事：
//   ①首页三项数字来源对齐 #905「必须人做的量」并走结构化需人工数（补差=超7天未付款数、
//     改单=H 空待处理数、交接=真未退回行数），不靠文案正则、不用未完结总数冒充；
//   ②回车/F4/数字键选 4/5/6 都不进详情页、不弹明细弹窗，只给各自金山表提示（链接断言以核到的真源为准）；
//   ③其它项详情页回归（删三当时）：17 号回车仍进详情；首页 ↑↓/F5 与 F6 重跑登记保留（只验登记，不真跑）；
//   ④交接「京东仓数据不是今天」闸门保留：不是今天 → 需人工数 null（画 —），不拿旧数报平安。
// 跑：node --test 客服工作巡检/tests/删三详情页.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const 临时根 = fs.mkdtempSync(path.join(os.tmpdir(), "删三详情页-记录-"));
process.env.XUNJIAN_RECORDS = 临时根;

const 项详情 = require("../tui/项详情");
const 进度 = require("../tui/进度");
const 总看板TUI = require("../tui/总巡检TUI");
const 重跑命令 = require("../tui/重跑命令");
const { 状态色 } = require("../tui/颜色");

const 去色 = (文本) => String(文本).replace(/\x1b\[[0-9;]*m/g, "");
const 今天紧凑 = () => new Date().toLocaleDateString("sv-SE").replace(/-/g, "");
const 昨天紧凑 = () => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toLocaleDateString("sv-SE").replace(/-/g, "");
};

/** 把某编号的快照目录临时换成夹具目录（与 ERP 测试同一手法），返回收尾函数 */
function 写夹具快照(编号, 文件名, 内容) {
  const 目录 = fs.mkdtempSync(path.join(os.tmpdir(), `删三详情页-${编号}-`));
  fs.writeFileSync(path.join(目录, 文件名), JSON.stringify(内容));
  const 原 = 项详情.来源表[String(编号)].目录;
  项详情.来源表[String(编号)].目录 = 目录;
  return {
    收() {
      项详情.来源表[String(编号)].目录 = 原;
      fs.rmSync(目录, { recursive: true, force: true });
      进度.清缓存();
    },
  };
}

const 金山提示们 = {
  4: /补差明细看金山表《2026年【补差】登记总表》 https:\/\/www\.kdocs\.cn\/l\/cdmYGaYwjDiJ/,
  5: /改单明细看金山表《营销与仓库异常订单处理登记表》子表「改单表」 https:\/\/www\.kdocs\.cn\/l\/csvonDeJ0BE2/,
  6: /交接明细看金山表《2026年【交接&跟进】表》子表「售后问题待跟进」 https:\/\/www\.kdocs\.cn\/l\/csnbSKbQM9pO/,
};

function 造app(编号) {
  const { 读总览 } = require("../tui/读巡检单");
  const 总览 = 读总览();
  return {
    总览,
    选中: 总览.明细.findIndex((x) => x.编号 === 编号),
    提示: "",
    弹窗: null,
    详情: null,
    columns: 170,
    contentHeight: 60,
    requestRender() {},
  };
}

test("删补差详情页：主管待办＝超7天未付款数（结构化需人工数），0 时画绿色 0", () => {
  // 夹具按补差脚本断言形状：待处理 = 未付款中超7天子集，两数恒等，这里故意把待处理数写成与统计一致的 2。
  const 夹具 = 写夹具快照(4, `补差表-${今天紧凑()}-120000.json`, {
    检查时间: "2026/12/10 12:00",
    表: "汇总",
    阈值天数: 7,
    扫描行数: 506,
    待处理数: 2,
    未付款数: 5,
    待处理: [{ 行号: 501 }, { 行号: 502 }],
    未付款: [{ 行号: 501, 超7天: true }, { 行号: 502, 超7天: true }],
    统计: { 扫到: 506, 待处理: 2, 未付款: 5, 未付款超7天: 2 },
  });
  try {
    进度.清缓存();
    const 值 = 进度.取进度(4);
    assert.equal(值.需人工数, 2, "主管待办必须结构化等于超期未补差数");
    assert.match(值.说明, /超 7 天未付款 2 条/);
    const 格 = 总看板TUI.待办格({ 编号: 4, 名: "补差表", 完: true }, 值, 值.文);
    assert.equal(格.文, "2");
    assert.equal(格.色, 状态色.待办);
  } finally {
    夹具.收();
  }

  const 零夹具 = 写夹具快照(4, `补差表-${今天紧凑()}-120000.json`, {
    阈值天数: 7,
    扫描行数: 506,
    待处理数: 0,
    未付款数: 1,
    待处理: [],
    未付款: [{ 行号: 507, 超7天: false }],
    统计: { 扫到: 506, 待处理: 0, 未付款: 1, 未付款超7天: 0 },
  });
  try {
    进度.清缓存();
    const 值 = 进度.取进度(4);
    assert.equal(值.需人工数, 0);
    const 格 = 总看板TUI.待办格({ 编号: 4, 名: "补差表", 完: true }, 值, 值.文);
    assert.equal(格.文, "0", "超期 0 条画绿色字体 0，不落「程序跑完」绿点逻辑");
    assert.equal(格.色, 状态色.完成);
  } finally {
    零夹具.收();
  }
});

test("删改单详情页：主管待办＝快照待处理数（H 空），结构化需人工数", () => {
  const 夹具 = 写夹具快照(5, `改单表-${今天紧凑()}-120000.json`, {
    数据行: 839,
    待处理数: 1,
    待处理: [{ 行号: 840, 平台订单号: "6920399381461610293" }],
  });
  try {
    进度.清缓存();
    const 值 = 进度.取进度(5);
    assert.equal(值.需人工数, 1, "主管待办必须结构化等于改单快照待处理数");
    const 格 = 总看板TUI.待办格({ 编号: 5, 名: "改单表", 完: true }, 值, 值.文);
    assert.equal(格.文, "1");
    assert.equal(格.色, 状态色.待办);
  } finally {
    夹具.收();
  }
});

test("删交接详情页：主管待办＝真未退回行数（非未完结总数）；京东仓不是今天时画 —", () => {
  const 结论行 = (核对结论) => ({ 核对结论 });
  const 夹具 = 写夹具快照(6, `售后问题待跟进-未完结-${今天紧凑()}T00-00-00.json`, {
    统计: { 已完结: 10, 未完结: 5, 全无匹配: 1 },
    未完结清单: [
      结论行("真未退回"),
      结论行("真未退回"),
      结论行("能勾：京东仓已退回"),
      结论行("能勾：湖南退货表已登记"),
      结论行("非主单：仅登记配件"),
    ],
  });
  const 导入文件 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "删三详情页-导入-")), "导入状态.json");
  fs.writeFileSync(导入文件, JSON.stringify({ csv: `京东仓退货-${今天紧凑()}.csv` }));
  try {
    // 走导出函数 + 导入路径注入：闸门日期由夹具决定，不依赖真实京东仓文件今天有没有更新。
    const 值 = 进度.进度_交接表({ 导入路径: 导入文件 });
    assert.equal(值.需人工数, 2, "主管待办必须是真未退回 2 条，不是未完结总数 5");
    assert.equal(值.文, "未退回 2 条");
    assert.match(值.说明, /能勾 2、非主单 1、未核 0；未完结共 5 条/);
    const 格 = 总看板TUI.待办格({ 编号: 6, 名: "交接跟进表商品退回核对", 完: true }, 值, 值.文);
    assert.equal(格.文, "2");
    assert.equal(格.色, 状态色.待办);

    // 京东仓数据停在昨天：不拿旧数据出名单，结构化给 null 让格画 —（既有闸门保留）。
    fs.writeFileSync(导入文件, JSON.stringify({ csv: `京东仓退货-${昨天紧凑()}.csv` }));
    const 旧值 = 进度.进度_交接表({ 导入路径: 导入文件 });
    assert.equal(旧值.需人工数, null);
    assert.equal(旧值.文, "等今日京东仓");
    const 旧格 = 总看板TUI.待办格({ 编号: 6, 名: "交接跟进表商品退回核对", 完: true }, 旧值, 旧值.文);
    assert.equal(旧格.文, "—");
  } finally {
    夹具.收();
    fs.rmSync(path.dirname(导入文件), { recursive: true, force: true });
  }
});

test("删三详情页：回车/F4/数字键选 4/5/6 都留首页，只给各自金山表提示", () => {
  const 页 = 总看板TUI.造清单页();
  for (const 编号 of [4, 5, 6]) {
    assert.ok(金山提示们[编号], `夹具缺 ${编号} 号的金山提示期望`);

    let app = 造app(编号);
    页.handleKey("enter", app);
    assert.equal(app.详情, null, `回车项${编号}不许再进详情页`);
    assert.match(app.提示, 金山提示们[编号], `回车项${编号}提示须含金山链接`);

    app = 造app(编号);
    页.handleKey("f4", app);
    assert.equal(app.弹窗, null, `F4项${编号}不许再弹明细弹窗`);
    assert.equal(app.详情, null);
    assert.match(app.提示, 金山提示们[编号]);

    app = 造app(编号);
    const 项序 = app.选中;
    app.选中 = 0;
    页.handleKey(总看板TUI.项按键(项序), app);
    assert.equal(app.选中, 项序, `数字快捷键仍应跳到项${编号}`);
    assert.equal(app.详情, null, `数字键跳项${编号}不许进详情页`);
    assert.match(app.提示, 金山提示们[编号]);
  }
});

test("删三详情页：首页渲染含补差/改单待办数字，选中行指金山表；F6 登记保留、首页键不误伤", () => {
  const 补差夹具 = 写夹具快照(4, `补差表-${今天紧凑()}-120000.json`, {
    阈值天数: 7,
    扫描行数: 506,
    待处理数: 2,
    未付款数: 5,
    待处理: [{}, {}],
    统计: { 扫到: 506, 待处理: 2, 未付款: 5, 未付款超7天: 2 },
  });
  const 改单夹具 = 写夹具快照(5, `改单表-${今天紧凑()}-120000.json`, {
    数据行: 839,
    待处理数: 1,
    待处理: [{ 行号: 840 }],
  });
  try {
    进度.清缓存();
    const { 读总览 } = require("../tui/读巡检单");
    const 总览 = 读总览();
    const app = {
      columns: 170,
      rows: 60,
      contentHeight: 60,
      选中: 总览.明细.findIndex((x) => x.编号 === 5),
      提示: "",
      相位: 0,
      总览,
      requestRender() {},
    };
    const 帧 = 去色(总看板TUI.造清单页().render(app).join("\n"));
    assert.match(帧, /补差表[^\n]*│\s*2\s*│/, "补差行右侧主管待办格应是超期未付款数 2");
    assert.match(帧, /改单表[^\n]*│\s*1\s*│/, "改单行右侧主管待办格应是待处理数 1");
    assert.match(帧, 金山提示们[5], "选中改单行时状态区应指金山表");
    assert.doesNotMatch(帧, /回车 → 没有独立界面（结果只落巡检单）[\s\S]*?改单表/, "改单选中行不许再写旧跳转文案");
  } finally {
    补差夹具.收();
    改单夹具.收();
  }

  // F6 重跑登记保留（只验登记与脚本存在，本测不真跑）：删详情页不动重跑命令。
  for (const 编号 of [4, 5, 6]) {
    assert.ok(重跑命令.有命令(编号), `${编号} 号必须仍登记 F6 重跑命令`);
    assert.equal(重跑命令.脚本问题(编号), "", `${编号} 号重跑脚本必须存在`);
  }

  // 首页 ↑↓ / F5 不误伤（详情页专属键才随页消失）：回车 6 留首页后 ↓ 仍走清单、F5 仍重读清提示。
  const 页 = 总看板TUI.造清单页();
  const app = 造app(6);
  页.handleKey("enter", app);
  assert.equal(app.详情, null);
  const 起序 = app.选中;
  页.handleKey("down", app);
  assert.equal(app.选中, 起序 + 1);
  assert.equal(app.详情, null);
  页.handleKey("f5", app);
  assert.equal(app.提示, "");
  assert.equal(app.详情, null);
});

test("删三详情页后回归（17 续删后更新）：17 号回车留首页给金山提示", () => {
  // 2026-12-10 删17棒：17 号详情页也已删（见 删17详情页.test.js），原「17 仍进详情」断言随口径更新，
  //   不再把已删入口当回归样本——本文件只钉 4/5/6，三页之外的回归样本改由删17棒的其它项断言承担。
  const 页 = 总看板TUI.造清单页("每周");
  const { 按频次 } = require("../tui/读巡检单");
  const 总览 = require("../tui/读巡检单").读总览();
  const app = 造app(17);
  app.总览 = 总览;
  app.选中 = 按频次(总览, "每周").明细.findIndex((x) => x.编号 === 17);
  页.handleKey("enter", app);
  assert.equal(app.详情, null, "17 号续删后回车不再进详情页");
  assert.match(app.提示, /天猫申诉明细看金山表《天猫退款申诉检查》 https:\/\/www\.kdocs\.cn\/l\/cjmeL2HefCPC/);
});
