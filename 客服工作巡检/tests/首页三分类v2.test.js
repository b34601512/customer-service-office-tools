// 首页三分类 v2（2026-12-10 老板令补：不要自动跑，只是分类，只记最后跑年月日）
// 盯五件事：
//   ①分组归属：每日=现每日项减天猫 17、每周=仪琳组（仅 17）、每月空占位；真源在巡检单.json 棒「频次」
//   ②默认每日页：造五页顺序 1每日/2每周/3每月/4探域AI优化/5售前聊天质检（2026-12-10 界面接入棒扩两单独菜单），造清单页() 默认每日
//   ③最后跑日期：渲染清单格只出 YYYY-MM-DD（取检测判据产物最新 mtime 的日期部分），没跑过出「—」，
//     不再出现「几秒前/几分前」相对提示与自动周期后缀；页头「最后跑日期」列在、客服主管待办列保留
//   ④不自动跑：F11 手按只提示取消（假执行器零调用）、定时重读一拍零执行（假执行器断言）、
//     源内不再有到期执行刷新/后台核验 spawn --查 的分发路径
//   ⑤F6 在每周页命中编号 17（假重跑命令+假执行器），回车/F4 在周页仍给金山提示不进详情、不起窗
// 红线：本文件绝不按回车在有界面项上（会真起窗，见按键链路前科）；查 5 号窗在跑测试前后由回执脚本查。
// 跑：node --test 客服工作巡检/tests/首页三分类v2.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const 总看板TUI = require("../tui/总巡检TUI");
const 读巡检单 = require("../tui/读巡检单");
const 新鲜度引擎 = require("../tui/新鲜度引擎");
const 检测 = require("../tui/检测");
const 重跑 = require("../tui/重跑");
const 重跑命令 = require("../tui/重跑命令");

const 去色 = (文本) => String(文本).replace(/\x1b\[[0-9;]*m/g, "");
const 金山17 = /天猫申诉明细看金山表《天猫退款申诉检查》 https:\/\/www\.kdocs\.cn\/l\/cjmeL2HefCPC/;

function 造app(频次 = "每日", 选中 = 0) {
  const 总览 = 读巡检单.读总览();
  const 页明细 = 读巡检单.按频次(总览, 频次).明细;
  return {
    总览,
    选中: 页明细.length ? Math.min(选中, 页明细.length - 1) : 0,
    提示: "",
    弹窗: null,
    详情: null,
    columns: 170,
    contentHeight: 60,
    requestRender() {},
  };
}

test("v2 分组归属：天猫 17 只在每周页，每日页无 17，每月空", () => {
  const 全 = 读巡检单.读总览();
  const 每日 = 读巡检单.按频次(全, "每日");
  const 每周 = 读巡检单.按频次(全, "每周");
  const 每月 = 读巡检单.按频次(全, "每月");

  assert.ok(!每日.明细.some((x) => x.编号 === 17), "每日页不许再有天猫退款申诉检查（17）");
  assert.deepEqual(每周.明细.map((x) => x.编号), [17], "每周页只应有仪琳 17 一项");
  assert.equal(每周.明细[0].负责, "仪琳");
  assert.equal(每周.明细[0].岗, "天猫平台退款申诉专员");
  assert.equal(每月.明细.length, 0, "每月页现为空（只留占位，不编项）");
  assert.deepEqual(读巡检单.频次们, ["每日", "每周", "每月"]);

  // 分组真源只一处：巡检单.json 棒「频次」标每周的是仪琳棒，其余三棒每日
  const 清单 = 读巡检单.读清单();
  const 频次表 = Object.fromEntries((清单.棒 || []).map((b) => [b.负责人, b.频次 || "每日"]));
  assert.equal(频次表["仪琳"], "每周");
  assert.equal(频次表["霍青桐"], "每日");
  assert.equal(频次表["李沅芷"], "每日");
  assert.equal(频次表["骆冰"], "每日");
});

test("v2 默认每日页：五页签顺序与造清单页() 缺省", () => {
  const 五页 = 总看板TUI.造五页();
  assert.deepEqual(
    五页.map((p) => `${p.key}.${p.title}`),
    ["1.每日", "2.每周", "3.每月", "4.探域AI优化", "5.售前聊天质检"],
    "页签顺序应为每日/每周/每月/探域AI优化/售前聊天质检，框架默认第一页即每日",
  );
  assert.deepEqual(
    总看板TUI.造三页().map((p) => p.title),
    ["每日", "每周", "每月"],
    "造三页兼容名仍只造三张清单页",
  );
  const 缺省 = 总看板TUI.造清单页();
  assert.equal(缺省.title, "每日");
  assert.equal(缺省.key, "1");
  assert.equal(缺省.频次, "每日");
});

test("v2 最后跑日期：清单格出 YYYY-MM-DD、未跑出 —，不再出相对时间", () => {
  const 临时目录 = fs.mkdtempSync(path.join(os.tmpdir(), "v2-最后跑-"));
  const 临时文件 = path.join(临时目录, "产物.json");
  fs.writeFileSync(临时文件, "{}", "utf8");
  // 本地时间中午，避免时区边缘把日期推到相邻日
  const 定时 = new Date(2026, 11, 1, 12, 0, 0);
  fs.utimesSync(临时文件, 定时, 定时);
  检测.判据[999] = { 名: "v2量测项", 文件: [临时目录], 有效期分钟: 60 * 24 * 30 };
  try {
    新鲜度引擎.清缓存();
    const 格 = 新鲜度引擎.渲染清单格(999, Date.now());
    assert.equal(格.文, "2026-12-01");
    assert.equal(新鲜度引擎.取最后跑日期(999), "2026-12-01");
    assert.doesNotMatch(格.文, /秒前|分前|时前|自动/);
    // 从未跑过：无判据编号 → —
    const 空格 = 新鲜度引擎.渲染清单格(998, Date.now());
    assert.equal(空格.文, "—");
  } finally {
    delete 检测.判据[999];
    新鲜度引擎.清缓存();
    fs.rmSync(临时目录, { recursive: true, force: true });
  }
});

test("v2 页头与列：最后跑日期列、计数文案（本页项数+总核验主项数）、每月占位、待办列保留", () => {
  const 全 = 读巡检单.读总览();
  // 注入确定核验口径，避免断言依赖当天快照是否已落盘：主项 15 与 --查 15 项口径一致
  const 总览 = {
    ...全,
    统计: { ...全.统计, 核验: { 真核过: 15, 口供: 0, 未跑: 0, 主项数: 15, 逐项: {}, 时: "09:00" } },
  };
  const 每日数 = 读巡检单.按频次(全, "每日").明细.length;

  const 日页 = 总看板TUI.造清单页("每日");
  const 日帧 = 去色(日页.render({ ...造app("每日"), 总览 }).join("\n"));
  assert.match(日帧, new RegExp(`每日页 ${每日数} 项 · 总核验 15 项`));
  assert.match(日帧, /最后跑日期/);
  assert.match(日帧, /客服主管待办/);
  assert.doesNotMatch(日帧, /数据新鲜度/);
  assert.doesNotMatch(日帧, /天猫退款申诉检查/, "每日页渲染不许出现天猫项名");
  assert.doesNotMatch(日帧, /\d+秒前|\d+分前|\d+时前/, "相对时间提示不许再上首页");

  const 周帧 = 去色(总看板TUI.造清单页("每周").render({ ...造app("每周"), 总览 }).join("\n"));
  assert.match(周帧, /每周页 1 项 · 总核验 15 项/);
  assert.match(周帧, /天猫退款申诉检查（插旗＋登记交接表）/);
  assert.match(周帧, /天猫平台退款申诉专员 · 仪琳/);

  const 月帧 = 去色(总看板TUI.造清单页("每月").render({ ...造app("每月"), 总览 }).join("\n"));
  assert.match(月帧, /每月页 0 项 · 总核验 15 项/);
  assert.match(月帧, /每月：暂无项（分类留位，不编项）/);
});

test("v2 不自动跑：F11 只提示、定时重读一拍零执行（假执行器断言）", () => {
  const 调用 = [];
  const 原执行刷新 = 新鲜度引擎.执行刷新;
  const 原到期 = 新鲜度引擎.检查到期自动刷新;
  const 原重跑一项 = 重跑.重跑一项;
  新鲜度引擎.执行刷新 = (...a) => { 调用.push(["执行刷新", ...a]); };
  新鲜度引擎.检查到期自动刷新 = (...a) => { 调用.push(["检查到期", ...a]); return 17; };
  重跑.重跑一项 = (...a) => { 调用.push(["重跑一项", ...a]); };
  try {
    const 周页 = 总看板TUI.造清单页("每周");
    const app = 造app("每周");
    周页.handleKey("f11", app);
    assert.match(app.提示, /自动跑已取消：本页只显示最后跑日期，要跑这一项手按 F6 重跑/);
    assert.equal(app.自动刷新弹窗, undefined, "F11 不许再开自动刷新设置弹窗");

    // 定时一拍：只重读显示数据，假执行器必须零调用（到期号故意返回 17 若还有分发必被抓）
    const app2 = 造app("每日");
    总看板TUI.定时重读一拍(app2);
    assert.ok(app2.总览 && app2.总览.日期, "定时一拍应已重读总览");

    assert.deepEqual(调用, [], `自动路径调了假执行器：${JSON.stringify(调用)}`);
  } finally {
    新鲜度引擎.执行刷新 = 原执行刷新;
    新鲜度引擎.检查到期自动刷新 = 原到期;
    重跑.重跑一项 = 原重跑一项;
  }

  // 源内静态钉死：到期分发与后台核验 spawn 不许回潮
  const 源 = fs.readFileSync(path.join(__dirname, "../tui/总巡检TUI.js"), "utf8");
  assert.doesNotMatch(源, /检查到期自动刷新\(编号们\)/);
  assert.doesNotMatch(源, /新鲜度引擎\.执行刷新\(到期号/);
  assert.doesNotMatch(源, /\[巡检单工具, "--查"\]/);
});

test("v2 每周页 F6 命中编号 17（假命令+假执行器），回车/F4 给金山提示", () => {
  const 周页 = 总看板TUI.造清单页("每周");

  let app = 造app("每周");
  周页.handleKey("enter", app);
  assert.equal(app.详情, null, "周页回车 17 不许进详情页");
  assert.match(app.提示, 金山17);

  app = 造app("每周");
  周页.handleKey("f4", app);
  assert.equal(app.弹窗, null, "周页 F4 17 不许弹明细弹窗");
  assert.match(app.提示, 金山17);

  // F6：17 本就没登记只读命令——先验真实口径直说没登记（不真跑）
  assert.equal(重跑命令.有命令(17), false);
  app = 造app("每周");
  周页.handleKey("f6", app);
  assert.ok(!app.重跑中, "没登记命令时 F6 不许留重跑中");
  assert.match(app.提示, /天猫退款申诉检查.*没登记只读重跑命令/);

  // 再以假命令+假执行器验「命中同编号」：若周页选中取错项，这里抓到的就不是 17
  const 原有命令 = 重跑命令.有命令;
  const 原重跑一项 = 重跑.重跑一项;
  let 收到编号 = null;
  重跑命令.有命令 = () => true;
  重跑.重跑一项 = (编号, 回调) => {
    收到编号 = 编号;
    回调({ 好: false, 编号, 错: "假执行器失败（测试）" });
  };
  try {
    app = 造app("每周");
    周页.handleKey("f6", app);
    assert.equal(收到编号, 17, "每周页 F6 必须把编号 17 交给重跑（按本页过滤取项）");
    assert.match(app.提示, /重跑失败：天猫退款申诉检查/);
  } finally {
    重跑命令.有命令 = 原有命令;
    重跑.重跑一项 = 原重跑一项;
  }
});
