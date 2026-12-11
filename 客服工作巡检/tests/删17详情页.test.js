// 2026-12-10 老板令删天猫申诉详情页（编号 17，同 ERP/补差/改单/交接同规格）：
//   明细只看金山表《天猫退款申诉检查》，首页只留「客服主管待办」数字。
// 盯四件事：
//   ①首页项 17 数字来源对齐 #905「必须人做的量」：需人工数＝复查报告风险＋待核行数
//     （results 逐行 category 前缀优先，summary 同前缀键兜底）；改前取进度(17) 恒 null，
//     待办格靠「项.完」回退画绿 0，风险行再多也看不出来。本测夹具 summary 故意与行数冲突，
//     钉死行数优先；今日真实报告风险 0、待核 0 时为结构化绿 0。
//   ②回车/F4/数字键选 17 都不进详情页、不弹明细弹窗，只给金山表提示；
//   ③首页渲染：项 17 行右侧是风险＋待核数，选中行指金山表且进度说明保留风险/待核/安全细项；
//   ④其它项回归：F4 有界面项仍弹明细弹窗、3 号仍给金山提示；首页 F5/F6 路径保留
//     （17 号本就没登记只读重跑命令，F6 直说去专项重跑，本测不真跑）。
// 跑：node --test 客服工作巡检/tests/删17详情页.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const 临时根 = fs.mkdtempSync(path.join(os.tmpdir(), "删17详情页-记录-"));
process.env.XUNJIAN_RECORDS = 临时根;

const 项详情 = require("../tui/项详情");
const 进度 = require("../tui/进度");
const 总看板TUI = require("../tui/总巡检TUI");
const 重跑命令 = require("../tui/重跑命令");
const { 状态色 } = require("../tui/颜色");

const 去色 = (文本) => String(文本).replace(/\x1b\[[0-9;]*m/g, "");
const 今天紧凑 = () => new Date().toLocaleDateString("sv-SE").replace(/-/g, "");
const 金山提示 = /天猫申诉明细看金山表《天猫退款申诉检查》 https:\/\/www\.kdocs\.cn\/l\/cjmeL2HefCPC/;

/** 把 17 号来源目录临时换成夹具目录（与 ERP/删三测试同一手法），返回收尾函数 */
function 写夹具快照(内容) {
  const 目录 = fs.mkdtempSync(path.join(os.tmpdir(), "删17详情页-"));
  fs.writeFileSync(path.join(目录, `复查报告-tmall-${今天紧凑()}-120000.json`), JSON.stringify(内容));
  const 原 = 项详情.来源表["17"].目录;
  项详情.来源表["17"].目录 = 目录;
  return {
    收() {
      项详情.来源表["17"].目录 = 原;
      fs.rmSync(目录, { recursive: true, force: true });
      进度.清缓存();
    },
  };
}

// v2 三分类后 17 在每周页：造app 按频次给选中序（周页只有 17，选中=页内序；每日样本仍走全量序兼容）
function 造app(编号, 频次 = "每日") {
  const { 读总览, 按频次 } = require("../tui/读巡检单");
  const 总览 = 读总览();
  return {
    总览,
    选中: 按频次(总览, 频次).明细.findIndex((x) => x.编号 === 编号),
    提示: "",
    弹窗: null,
    详情: null,
    columns: 170,
    contentHeight: 60,
    requestRender() {},
  };
}

// 手工数：风险行 1（orderId 1）＋待核行 2（待核 1 行＋待人工核 1 行）＋安全行 2，共 5 单。
// summary 故意写成 9/9/0 与行数冲突：钉死「行数优先」，不许拿汇总数冒充行数。
const 非零夹具 = {
  generatedAt: "2026-12-10T03:25:28.055Z",
  orderCount: 5,
  summary: { 风险: 9, 待核: 9, 安全: 0 },
  results: [
    { orderId: "1", category: "风险：已发货未登记退货（夹具）" },
    { orderId: "2", category: "待核：ERP无此单（夹具）" },
    { orderId: "3", category: "待人工核：缺回读（夹具）" },
    { orderId: "4", category: "安全：已登记（夹具）" },
    { orderId: "5", category: "安全：ERP已作废（夹具）" },
  ],
};

test("删17详情页：主管待办＝风险＋待核行数（results 优先于 summary），0 时画绿色 0", () => {
  const 夹具 = 写夹具快照(非零夹具);
  try {
    进度.清缓存();
    const 值 = 进度.取进度(17);
    assert.equal(值.需人工数, 3, "主管待办必须结构化等于风险行1＋待核行2，不拿 summary 的 18 冒充");
    assert.equal(值.文, "风险 1、待核 2");
    assert.match(值.说明, /复查 5 单：风险 1、待核 2、安全 2/);
    const 格 = 总看板TUI.待办格({ 编号: 17, 名: "天猫退款申诉检查（插旗＋登记交接表）", 完: true }, 值, 值.文);
    assert.equal(格.文, "3");
    assert.equal(格.色, 状态色.待办);
  } finally {
    夹具.收();
  }

  const 零夹具 = 写夹具快照({
    orderCount: 2,
    summary: { 风险: 0, 待核: 0, 安全: 2 },
    results: [
      { orderId: "1", category: "安全：已登记（夹具）" },
      { orderId: "2", category: "安全：ERP已作废（夹具）" },
    ],
  });
  try {
    进度.清缓存();
    const 值 = 进度.取进度(17);
    assert.equal(值.需人工数, 0);
    const 格 = 总看板TUI.待办格({ 编号: 17, 名: "天猫退款申诉检查（插旗＋登记交接表）", 完: true }, 值, 值.文);
    assert.equal(格.文, "0", "风险＋待核 0 条画绿色字体 0（结构化真数，不是「项.完」回退）");
    assert.equal(格.色, 状态色.完成);
  } finally {
    零夹具.收();
  }
});

test("删17详情页：没有 results 时退 summary 同前缀键；两样都没有给 null 画 —，不猜 0", () => {
  // 旧报告形状：summary 键是长名「风险-…」「待人工核-…」，与 results 分类前缀同口径。
  const 旧形状 = 写夹具快照({
    orderCount: 7,
    summary: { "风险-已发货未登记退货": 2, "待人工核-ERP无此单": 1, "安全-已登记退货": 4 },
  });
  try {
    进度.清缓存();
    const 值 = 进度.取进度(17);
    assert.equal(值.需人工数, 3);
    assert.match(值.说明, /风险 2、待核 1、安全 4/);
  } finally {
    旧形状.收();
  }

  const 读不懂 = 写夹具快照({ orderCount: 3 });
  try {
    进度.清缓存();
    const 值 = 进度.取进度(17);
    assert.equal(值.需人工数, null);
    const 格 = 总看板TUI.待办格({ 编号: 17, 名: "天猫退款申诉检查（插旗＋登记交接表）", 完: true }, 值, 值.文);
    assert.equal(格.文, "—", "报告读不懂画 —，不拿旧数或完勾报平安");
  } finally {
    读不懂.收();
  }
});

test("删17详情页：回车/F4/数字键选 17 都留首页，只给金山表提示", () => {
  const 页 = 总看板TUI.造清单页("每周");

  let app = 造app(17, "每周");
  页.handleKey("enter", app);
  assert.equal(app.详情, null, "回车项17不许再进详情页");
  assert.match(app.提示, 金山提示, "回车项17提示须含金山链接");

  app = 造app(17, "每周");
  页.handleKey("f4", app);
  assert.equal(app.弹窗, null, "F4项17不许再弹明细弹窗");
  assert.equal(app.详情, null);
  assert.match(app.提示, 金山提示);

  app = 造app(17, "每周");
  const 项序 = app.选中;
  app.选中 = 0;
  页.handleKey(总看板TUI.项按键(项序), app);
  assert.equal(app.选中, 项序, "数字快捷键仍应跳到项17");
  assert.equal(app.详情, null, "数字键跳项17不许进详情页");
  assert.match(app.提示, 金山提示);
});

test("删17详情页：首页渲染含待办数字3与风险/待核细项，选中行指金山表；F6/F5/↑↓ 保留", () => {
  const 夹具 = 写夹具快照(非零夹具);
  try {
    进度.清缓存();
    const { 读总览, 按频次 } = require("../tui/读巡检单");
    const 总览 = 读总览();
    const app = {
      columns: 170,
      rows: 60,
      contentHeight: 60,
      选中: 按频次(总览, "每周").明细.findIndex((x) => x.编号 === 17),
      提示: "",
      相位: 0,
      总览,
      requestRender() {},
    };
    const 帧 = 去色(总看板TUI.造清单页("每周").render(app).join("\n"));
    assert.match(帧, /天猫退款申诉检查[^\n]*│\s*3\s*│/, "项17行右侧主管待办格应是风险＋待核数 3");
    assert.match(帧, 金山提示, "选中项17时状态区应指金山表");
    assert.match(帧, /风险 1、待核 2、安全 2/, "细项计数仍在首页进度说明文");
    assert.doesNotMatch(帧, /回车 → 没有独立界面（结果只落巡检单）/, "选中项17不许再写旧跳转文案");
  } finally {
    夹具.收();
  }

  // F6 路径保留、17 号登记口径不变（本就没登记只读命令）：直说去专项重跑，不真跑、不假装跑了。
  assert.equal(重跑命令.有命令(17), false, "17 号不登记只读重跑命令（要开浏览器插旗）");
  assert.match(重跑命令.脚本问题(17), /没登记只读重跑命令/);
  const 页 = 总看板TUI.造清单页("每周");
  let app = 造app(17, "每周");
  页.handleKey("f6", app);
  assert.equal(app.详情, null);
  assert.ok(!app.重跑中, "没登记命令时 F6 不许起重跑");
  assert.match(app.提示, /没登记只读重跑命令/);

  // 首页 ↑↓ / F5 不误伤（详情页专属键才随页消失）：回车 17 留首页后 ↓ 仍走清单、F5 仍重读清提示。
  //   2026-12-10 界面接入棒后周页可选行=真实17+6占位共7行，↓ 从17行进到首占位行（旧「仅1项自回绕0」作废）。
  app = 造app(17, "每周");
  页.handleKey("enter", app);
  assert.equal(app.详情, null);
  const 起序 = app.选中;
  页.handleKey("down", app);
  assert.equal(app.选中, (起序 + 1) % 7, "周页 ↓ 应在真实+占位7行可选行内移动");
  assert.equal(app.详情, null);
  页.handleKey("f5", app);
  assert.equal(app.提示, "");
  assert.equal(app.详情, null);
});

test("删17详情页后回归：其它项 F4 明细弹窗照常，3 号仍给各自金山提示", () => {
  const 页 = 总看板TUI.造清单页();

  // 有界面项的 F4 明细弹窗仍在（短路只认 3/4/5/6/13/17 六项，不许误伤其它项；
  //   样本原用 13 号，2026-12-10 删13棒后 13 也已删，改用 12 号——见 删13详情页.test.js）。
  let app = 造app(12);
  页.handleKey("f4", app);
  assert.ok(app.弹窗, "抽查其它项（12）F4 仍应弹明细弹窗");
  assert.equal(app.弹窗.种, "明细");
  assert.equal(app.详情, null);
  assert.doesNotMatch(String(app.提示), 金山提示, "其它项 F4 不许给天猫金山提示");

  app = 造app(3);
  页.handleKey("f4", app);
  assert.equal(app.弹窗, null);
  assert.equal(app.详情, null);
  assert.match(app.提示, /ERP 明细看金山表《ERP 未审核》/);
});
