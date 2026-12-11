// 2026-12-10 老板令删后台售后详情页（编号 13，同 ERP/补差/改单/交接/天猫申诉同规格）：
//   明细只看金山表《退款检测表》子表「售后镜像」，首页只留「客服主管待办」数字；
//   原「打开 22 号窗」子 TUI 引导随页删净（界面清单不再登记 13）。
// 盯四件事：
//   ①首页项 13 数字来源对齐：需人工数＝快照有漏条数（明细 类型==="有漏" 逐行复算优先，
//     统计.有漏条 兜底）。改前这里返回 有漏＋退款货物漏拦（2026-12-10 13:20 快照实测
//     2＋9＝11，黄字 11），本测夹具镜像当日两行有漏（pdd02 逐单行＋pdd03 计数行），
//     钉死只数有漏 2、漏拦不进计数也不进说明；读不懂给 null 画「—」，不猜 0。
//   ②回车/F4/数字键选 13 都不进详情页、不弹明细弹窗、不起 22 号窗，只给金山表提示；
//   ③首页渲染：项 13 行右侧是数字格（今日真快照为 2），选中行指金山表且进度说明保留
//     有漏店数/待商家动作数与金额（渲染断言用模式不写死当日数，今日=2 的离屏实测在回执）；
//   ④其它项回归：F4 有界面项（12）仍弹明细弹窗、3 号仍给各自金山提示；首页 F5/F6/↑↓ 保留
//     （13 号本就没登记只读重跑命令，F6 直说没登记，本测不真跑）。
// 跑：node --test 客服工作巡检/tests/删13详情页.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const 临时根 = fs.mkdtempSync(path.join(os.tmpdir(), "删13详情页-记录-"));
process.env.XUNJIAN_RECORDS = 临时根;

const 进度 = require("../tui/进度");
const 总看板TUI = require("../tui/总巡检TUI");
const 重跑命令 = require("../tui/重跑命令");
const 界面清单 = require("../tui/界面清单");
const { 状态色 } = require("../tui/颜色");

const 去色 = (文本) => String(文本).replace(/\x1b\[[0-9;]*m/g, "");
const 金山提示 = /后台售后明细看金山表《退款检测表》子表「售后镜像」 https:\/\/www\.kdocs\.cn\/l\/cslE4qMbsUH1/;

// 夹具镜像 2026-12-10 13:20 快照形状：有漏 2 行（pdd02 逐单＋pdd03 计数占位行）、
//   待商家动作走统计字段（10 单 ¥4292.1）。另放一行途中退货——不算有漏，不得进计数。
const 非零快照 = {
  统计: { 店数: 14, 未读到店: 0, 有漏店: 2, 有漏条: 2, 待商家动作条: 10, 待商家动作金额: 4292.1 },
  明细: [
    { 类型: "有漏", 平台: "拼多多", 店键: "pdd02", 订单号: "261121-686083305111363", 金额: 398 },
    { 类型: "有漏", 平台: "拼多多", 店键: "pdd03", 订单号: "", 金额: 0 },
    { 类型: "途中退货·拦截中", 平台: "拼多多", 店键: "pdd02", 订单号: "999", 金额: 1 },
    { 类型: "待商家动作", 平台: "拼多多", 店键: "pdd02", 订单号: "888", 金额: 498 },
  ],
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

test("删13详情页：主管待办＝有漏条数（明细逐行复算），黄字数字非绿回退，说明带店数/待商家动作与金额", () => {
  const 值 = 进度.进度_22号({ 快照: 非零快照 });
  assert.equal(值.需人工数, 2, "主管待办必须结构化等于有漏行数 2（pdd02＋pdd03），不叠加退款货物漏拦");
  assert.equal(值.文, "14/14 店");
  assert.match(值.说明, /有漏 2 条、2 店、待商家动作 10 单、金额 ¥4292\.1/);
  assert.doesNotMatch(值.说明, /退款货物/, "退款货物漏拦已退出首页数字与说明，去金山表看");
  const 格 = 总看板TUI.待办格({ 编号: 13, 名: "后台售后漏处理", 完: true }, 值, 值.文);
  assert.equal(格.文, "2");
  assert.equal(格.色, 状态色.待办, "有漏>0 画黄色数字，不落「项.完」绿色回退");

  const 零值 = 进度.进度_22号({
    快照: {
      统计: { 店数: 14, 未读到店: 0, 有漏店: 0, 有漏条: 0, 待商家动作条: 1, 待商家动作金额: 498 },
      明细: [{ 类型: "待商家动作", 店键: "pdd02", 订单号: "888", 金额: 498 }],
    },
  });
  assert.equal(零值.需人工数, 0);
  const 零格 = 总看板TUI.待办格({ 编号: 13, 名: "后台售后漏处理", 完: true }, 零值, 零值.文);
  assert.equal(零格.文, "0", "有漏 0 条画绿色字体 0（结构化真数）");
  assert.equal(零格.色, 状态色.完成);
});

test("删13详情页：没有明细数组时退统计.有漏条；两样都没有给 null 画 —，不猜 0", () => {
  const 退统计 = 进度.进度_22号({
    快照: { 统计: { 店数: 14, 未读到店: 0, 有漏店: 2, 有漏条: 3, 待商家动作条: 2, 待商家动作金额: 100 } },
  });
  assert.equal(退统计.需人工数, 3, "无明细数组时退快照统计.有漏条");
  assert.match(退统计.说明, /有漏 3 条、2 店、待商家动作 2 单、金额 ¥100/);

  const 读不懂 = 进度.进度_22号({ 快照: { 统计: { 店数: 14 } } });
  assert.equal(读不懂.需人工数, null);
  const 格 = 总看板TUI.待办格({ 编号: 13, 名: "后台售后漏处理", 完: true }, 读不懂, 读不懂.文);
  assert.equal(格.文, "—", "快照读不懂画 —，不拿旧数或完勾报平安");
});

test("删13详情页：回车/F4/数字键选 13 都留首页，只给金山表提示；界面清单不再登记 13", () => {
  assert.equal(界面清单.取界面(13), null, "13 号子 TUI 引导须删净：界面清单不许再登记 22 号窗");
  const 页 = 总看板TUI.造清单页();

  let app = 造app(13);
  页.handleKey("enter", app);
  assert.equal(app.详情, null, "回车项13不许再进详情页/后台售后服务单漏处理检查项目窗");
  assert.match(app.提示, 金山提示, "回车项13提示须含金山链接");

  app = 造app(13);
  页.handleKey("f4", app);
  assert.equal(app.弹窗, null, "F4项13不许再弹明细弹窗");
  assert.equal(app.详情, null);
  assert.match(app.提示, 金山提示);

  app = 造app(13);
  const 项序 = app.选中;
  app.选中 = 0;
  页.handleKey(总看板TUI.项按键(项序), app);
  assert.equal(app.选中, 项序, "数字快捷键仍应跳到项13");
  assert.equal(app.详情, null, "数字键跳项13不许进详情页");
  assert.match(app.提示, 金山提示);
});

test("删13详情页：首页渲染数字格与说明细项，选中行指金山表、不再写打开后台售后服务单漏处理检查项目窗；F6/F5/↑↓ 保留", () => {
  进度.清缓存();
  const { 读总览 } = require("../tui/读巡检单");
  const 总览 = 读总览();
  const app = {
    columns: 170,
    rows: 60,
    contentHeight: 60,
    选中: 总览.明细.findIndex((x) => x.编号 === 13),
    提示: "",
    相位: 0,
    总览,
    requestRender() {},
  };
  const 帧 = 去色(总看板TUI.造清单页().render(app).join("\n"));
  assert.match(帧, /后台售后漏处理[^\n]*│\s*\d+\s*│/, "项13行右侧主管待办格应是数字格（今日真快照为有漏条数）");
  assert.match(帧, 金山提示, "选中项13时状态区应指金山表");
  assert.match(帧, /有漏 \d+ 条、\d+ 店、待商家动作 \d+ 单、金额 ¥/, "细项计数仍在首页进度说明文");
  assert.doesNotMatch(帧, /回车 → 22号/, "选中项13不许再写打开后台售后服务单漏处理检查项目窗引导");
  进度.清缓存();

  // F6 路径保留、13 号登记口径不变（本就没登记只读命令）：直说没登记，不真跑、不假装跑了。
  assert.equal(重跑命令.有命令(13), false, "13 号不登记只读重跑命令（看板不代跑）");
  assert.match(重跑命令.脚本问题(13), /没登记只读重跑命令/);
  const 页 = 总看板TUI.造清单页();
  let app2 = 造app(13);
  页.handleKey("f6", app2);
  assert.equal(app2.详情, null);
  assert.ok(!app2.重跑中, "没登记命令时 F6 不许起重跑");
  assert.match(app2.提示, /没登记只读重跑命令，看板不代跑/);
  assert.doesNotMatch(String(app2.提示), /22号/, "F6 提示不许再把人领去后台售后服务单漏处理检查项目窗");

  // 首页 ↑↓ / F5 不误伤（详情页专属键才随页消失）：回车 13 留首页后 ↓ 仍走清单、F5 仍重读清提示。
  app2 = 造app(13);
  页.handleKey("enter", app2);
  assert.equal(app2.详情, null);
  const 起序 = app2.选中;
  页.handleKey("down", app2);
  // v2 三分类：↓ 回绕按本页（每日）项数，全量项数已含每周 17、不再作回绕分母
  assert.equal(app2.选中, (起序 + 1) % require("../tui/读巡检单").按频次(app2.总览, "每日").明细.length);
  assert.equal(app2.详情, null);
  页.handleKey("f5", app2);
  assert.equal(app2.提示, "");
  assert.equal(app2.详情, null);
});

test("删13详情页后回归：其它项 F4 明细弹窗照常（样本改 12），3 号仍给各自金山提示", () => {
  const 页 = 总看板TUI.造清单页();

  // 有界面项的 F4 明细弹窗仍在（短路只认 3/4/5/6/13/17 六项，不许误伤其它项；样本由已删的 13 改 12）。
  let app = 造app(12);
  页.handleKey("f4", app);
  assert.ok(app.弹窗, "抽查其它项（12）F4 仍应弹明细弹窗");
  assert.equal(app.弹窗.种, "明细");
  assert.equal(app.弹窗.项.编号, 12);
  assert.equal(app.详情, null);
  assert.doesNotMatch(String(app.提示), 金山提示, "其它项 F4 不许给退款检测金山提示");

  app = 造app(3);
  页.handleKey("f4", app);
  assert.equal(app.弹窗, null);
  assert.equal(app.详情, null);
  assert.match(app.提示, /ERP 明细看金山表《ERP 未审核》/);
});
