// 总看板界面接入（2026-12-10 老板令棒）：五页签、每周 6 行未接入占位、发货群【强制】手工-lite、页签亮色。
// 盯：①五页签名序 1每日2每周3每月4探域AI优化5售前聊天质检，默认每日
//     ②框架菜单栏色：当前页亮蓝底亮白字（104/97）、其余亮青字（96），无近黑/反色/暗蓝
//     ③计数隔离：每日真实 9、每周真实仍只有 17、占位不进读总览/按频次（--查 15 项另由 CLI 回执取证）
//     ④每周占位分区 6 行：组/名在、日期/待办「—」（发货群 F8 后日期=当天）、状态点不亮绿、只在每周页
//     ⑤发货群 F8 独立小文件落盘+读回（临时文件注入，重启=重读文件），回车只提示不起窗、无 F6
//     ⑥两单独菜单只有占位行，回车不起窗、←→/数字放行框架
// 红线：测试禁真起窗——所有会走到 打开项 的路径都先注入假起窗函数并断言零调用（电话窗修复棒模式）。
// 跑：node --test 客服工作巡检/tests/界面接入五页签.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");

const 共享 = "D:/硅基公司/共享/工具/tui";
const { TUI应用 } = require(`${共享}/tuiApp.js`);
const ansi = require(`${共享}/ansi.js`);
const 总看板TUI = require("../tui/总巡检TUI");
const 读巡检单 = require("../tui/读巡检单");
const 周占位 = require("../tui/每周占位");

const 去色 = (文本) => String(文本).replace(/\x1b\[[0-9;]*m/g, "");
const 今天上海 = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });

function 造app(频次 = "每周", 选中 = 0, 发货群文件) {
  const 总览 = 读巡检单.读总览();
  const 页明细 = 读巡检单.按频次(总览, 频次).明细;
  const 记录 = [];
  return {
    总览,
    选中: 页明细.length ? Math.min(选中, 页明细.length - 1) : 0,
    提示: "",
    弹窗: null,
    详情: null,
    columns: 190,
    contentHeight: 70,
    requestRender() {},
    发货群文件,
    起窗记录: 记录,
    起窗函数(叫法) {
      记录.push(叫法);
      return { 码: 0, 话: "假起窗成功（测试注入，零真实 spawn）" };
    },
  };
}

function 造框架(当前页 = 0) {
  const out = new EventEmitter();
  out.columns = 190;
  out.rows = 45;
  out.write = () => {};
  const app = new TUI应用({
    title: "客服工作巡检",
    pages: 总看板TUI.造五页(),
    output: out,
    statusBarProvider: () => ["x"],
    footerProvider: () => "y",
  });
  app.currentPageIndex = 当前页;
  return app;
}

test("五页签齐：名序 1每日 2每周 3每月 4探域AI优化 5售前聊天质检，默认每日页", () => {
  const 五页 = 总看板TUI.造五页();
  assert.deepEqual(
    五页.map((p) => `${p.key}.${p.title}`),
    ["1.每日", "2.每周", "3.每月", "4.探域AI优化", "5.售前聊天质检"],
  );
  assert.deepEqual(
    总看板TUI.页签表.map((x) => x.title),
    ["每日", "每周", "每月", "探域AI优化", "售前聊天质检"],
  );
  const 框架 = 造框架();
  assert.equal(框架.currentPageIndex, 0, "框架默认停在第一页");
  assert.equal(框架.page.title, "每日", "默认页必须是每日");
  const 菜单 = 去色(框架.构建菜单栏(190));
  for (const 名 of ["1每日", "2每周", "3每月", "4探域AI优化", "5售前聊天质检"]) {
    assert.ok(菜单.includes(名), `菜单栏缺页签「${名}」：${菜单}`);
  }
});

test("页签颜色：当前页亮蓝底亮白字、其余亮青字，无近黑/反色/暗蓝（列实际色值）", () => {
  // ansi 真源实际色值：bgBrightBlue=104、brightWhite=97、brightCyan=96
  assert.equal(ansi.ANSI代码.bgBrightBlue, "\x1b[104m");
  assert.equal(ansi.ANSI代码.brightWhite, "\x1b[97m");
  assert.equal(ansi.ANSI代码.brightCyan, "\x1b[96m");

  const 框架 = 造框架(0);
  const 菜单 = 框架.构建菜单栏(190);
  assert.ok(
    菜单.includes("\x1b[104m\x1b[97m 1每日 "),
    `当前页（每日）应为亮蓝底104+亮白字97，实际菜单栏：${JSON.stringify(菜单)}`,
  );
  for (const 名 of ["2每周", "3每月", "4探域AI优化", "5售前聊天质检"]) {
    assert.ok(
      菜单.includes(`\x1b[96m ${名} `),
      `其余页签「${名}」应为亮青字96，实际菜单栏：${JSON.stringify(菜单)}`,
    );
  }
  assert.doesNotMatch(菜单, /\x1b\[7m/, "不许再用 reverse（黑底字近黑的根因）");
  assert.doesNotMatch(菜单, /\x1b\[30m/, "不许有黑色前景30");
  assert.doesNotMatch(菜单, /\x1b\[90m/, "不许有灰色90");
  assert.doesNotMatch(菜单, /\x1b\[94m/, "不许回潮暗亮蓝94（brightBlue）");

  // 切到第 4 页：亮底高亮必须跟着当前页走、其余仍亮青
  const 框架4 = 造框架(3);
  const 菜单4 = 框架4.构建菜单栏(190);
  assert.ok(菜单4.includes("\x1b[104m\x1b[97m 4探域AI优化 "), `切到探域页后当前页高亮应落在4，实际：${JSON.stringify(菜单4)}`);
  assert.ok(菜单4.includes("\x1b[96m 1每日 "), "非当前页每日应回落亮青字96");
});

test("计数隔离：每日真实 9 不变、每周真实仍只有 17、占位不进数据层", () => {
  const 全 = 读巡检单.读总览();
  const 每日 = 读巡检单.按频次(全, "每日");
  const 每周 = 读巡检单.按频次(全, "每周");

  assert.equal(每日.明细.length, 9, `每日页应仍 9 项，实际 ${每日.明细.length}：${每日.明细.map((x) => x.编号)}`);
  assert.deepEqual(每日.明细.map((x) => x.编号), [15, 1, 2, 3, 4, 5, 6, 12, 13]);
  assert.deepEqual(每周.明细.map((x) => x.编号), [17], "每周页真实项仍只有天猫 17");
  assert.equal(全.明细.length, 10, "读总览总真实行数仍 10（9+1），占位不许混进数据层");
  assert.ok(
    全.明细.every((x) => Number.isInteger(x.编号)),
    "数据层每行编号必须都是整数编号，占位键不许进来",
  );
  // 页头计数文案五页同时成立：本页真实项数 + 总核验主项数，占位不计数
  const 总览注 = {
    ...全,
    统计: { ...全.统计, 核验: { 真核过: 15, 口供: 0, 未跑: 0, 主项数: 15, 逐项: {}, 时: "09:00" } },
  };
  const 周帧 = 去色(
    总看板TUI.造清单页("每周").render({ ...造app("每周"), 总览: 总览注 }).join("\n"),
  );
  assert.match(周帧, /每周页 1 项 · 总核验 15 项/, "周页头计数应只数真实 1 项（占位不计数）");
  const 日帧 = 去色(
    总看板TUI.造清单页("每日").render({ ...造app("每日"), 总览: 总览注 }).join("\n"),
  );
  assert.match(日帧, /每日页 9 项 · 总核验 15 项/);
});

test("每周占位分区：6 行只在每周页，组/名在、日期待办均为 —、状态点不亮绿", () => {
  const 临时目录 = fs.mkdtempSync(path.join(os.tmpdir(), "五页签-占位-"));
  const 发货群文件 = path.join(临时目录, "发货群强制检查.json"); // 不存在=未标记
  try {
    assert.equal(周占位.占位表.length, 6, "占位应恰 6 行");
    const 周页 = 总看板TUI.造清单页("每周");
    const app = 造app("每周", 0, 发货群文件);
    const 原帧行 = 周页.render(app);
    const 周帧 = 去色(原帧行.join("\n"));
    assert.match(周帧, /未接入分区（功能待补 · 不计数）/, "每周页须有未接入占位分区名");
    assert.match(周帧, /天猫退款申诉检查（插旗＋登记交接表）/, "真实项天猫 17 仍在");

    for (const 占位 of 周占位.占位表) {
      assert.ok(周帧.includes(`${占位.组}：${占位.名}`), `每周帧缺占位行「${占位.组}：${占位.名}」`);
      const 原行 = 原帧行.find((行) => 去色(行).includes(占位.名));
      assert.ok(原行, `找不到占位行原文行：${占位.名}`);
      const 纯 = 去色(原行);
      assert.ok(纯.includes("○"), `占位行状态点应为灰 ○：${纯}`);
      assert.ok(!原行.includes("\x1b[92m"), `占位行不许亮绿（92）：${JSON.stringify(原行)}`);
      assert.ok(原行.includes("\x1b[90m"), `占位行状态点应为灰色90：${JSON.stringify(原行)}`);
      assert.match(纯, /—/, `占位行日期/待办应为 —：${纯}`);
      assert.doesNotMatch(纯, /\d{4}-\d{2}-\d{2}/, `未标记前占位行不许出现日期：${纯}`);
      assert.ok(纯.includes("未接入"), `占位行须标「未接入」：${纯}`);
    }

    // 每日/每月页不得出现占位分区与占位行名
    for (const 频次 of ["每日", "每月"]) {
      const 帧 = 去色(总看板TUI.造清单页(频次).render(造app(频次, 0, 发货群文件)).join("\n"));
      assert.doesNotMatch(帧, /未接入分区/, `${频次}页不许出现每周占位分区`);
      for (const 占位 of 周占位.占位表) {
        assert.ok(!帧.includes(占位.名), `${频次}页不许出现占位行「${占位.名}」`);
      }
    }
  } finally {
    fs.rmSync(临时目录, { recursive: true, force: true });
  }
});

test("发货群【强制】F8：标今天并独立落盘，读回/重启仍是当天；回车与 F6 不起窗不重跑", () => {
  const 临时目录 = fs.mkdtempSync(path.join(os.tmpdir(), "五页签-发货群-"));
  const 发货群文件 = path.join(临时目录, "发货群强制检查.json");
  try {
    const 周页 = 总看板TUI.造清单页("每周");
    // 可选序：0=真实17，其后 1..6 = 占位表；发货群是占位表第 6 行 → 选中 6
    const 发货群序 = 1 + 周占位.占位表.findIndex((x) => 周占位.是发货群(x));
    assert.equal(发货群序, 6);

    const app = 造app("每周", 0, 发货群文件);
    app.选中 = 发货群序;

    // 回车：只给手工核提示，假起窗零调用、不进详情
    周页.handleKey("enter", app);
    assert.deepEqual(app.起窗记录, [], "发货群回车不许起窗");
    assert.equal(app.详情, null);
    assert.match(app.提示, /搜【强制】人工核/);
    assert.match(app.提示, /无重复发货且没有退款/);
    assert.match(app.提示, /按 F8 标最后检查日期/);

    // F6：明示无重跑、不留重跑中、假起窗零调用
    周页.handleKey("f6", app);
    assert.ok(!app.重跑中, "发货群 F6 不许进入重跑");
    assert.match(app.提示, /检查发货群【强制】.*未接入（功能待补），无重跑/);
    assert.deepEqual(app.起窗记录, []);

    // F8 标一次 → 当天日期落盘
    周页.handleKey("f8", app);
    const 今天 = 今天上海();
    assert.match(app.提示, new RegExp(`最后检查日期 ${今天}`));
    assert.equal(周占位.读发货群检查日期(发货群文件), 今天, "标后立即读回应为当天");
    const 落盘 = JSON.parse(fs.readFileSync(发货群文件, "utf8"));
    assert.equal(落盘.最后检查日期, 今天);
    assert.match(落盘.说明, /搜「强制」/);

    // 同日再按 F8 幂等（不toggle掉）
    周页.handleKey("f8", app);
    assert.equal(周占位.读发货群检查日期(发货群文件), 今天);

    // 重启=新建 app 只读同一文件：渲染行日期=当天、待办仍「—」
    const app2 = 造app("每周", 0, 发货群文件);
    const 帧行 = 周页.render(app2);
    const 行 = 帧行.find((x) => 去色(x).includes("检查发货群【强制】"));
    assert.ok(行, "重启读帧应有发货群行");
    const 纯行 = 去色(行);
    assert.ok(纯行.includes(今天), `发货群行应显示当天 ${今天}：${纯行}`);
    // 客服主管待办列仍为「—」：日期之后应还有一个破折号格
    const 日期后 = 纯行.slice(纯行.indexOf(今天) + 今天.length);
    assert.ok(日期后.includes("—"), `发货群待办列应仍为 —：${纯行}`);

    // 其余占位行 F8 不标记、不写发货群文件
    const 未标记文件 = path.join(临时目录, "未标记.json");
    const app3 = 造app("每周", 0, 未标记文件);
    app3.选中 = 1; // 水笙第一行
    周页.handleKey("f8", app3);
    assert.match(app3.提示, /未接入（功能待补），F8 不标记/);
    assert.ok(!fs.existsSync(未标记文件), "非发货群占位 F8 不许落任何标记文件");
  } finally {
    fs.rmSync(临时目录, { recursive: true, force: true });
  }
});

test("占位行回车：只给提示不起窗（程英指退款列表、温青青指对接表子表）", () => {
  const 周页 = 总看板TUI.造清单页("每周");
  const 临时目录 = fs.mkdtempSync(path.join(os.tmpdir(), "五页签-回车-"));
  const 发货群文件 = path.join(临时目录, "发货群强制检查.json");
  try {
    周占位.占位表.forEach((占位, i) => {
      const app = 造app("每周", 0, 发货群文件);
      app.选中 = 1 + i;
      周页.handleKey("enter", app);
      assert.deepEqual(app.起窗记录, [], `占位「${占位.名}」回车不许起窗`);
      assert.equal(app.详情, null, `占位「${占位.名}」回车不许进详情`);
      assert.ok(
        String(app.提示).includes(去色(占位.回车提示).slice(0, 12)),
        `占位「${占位.名}」提示应对上回车提示，实际：${app.提示}`,
      );
    });

    const 程英 = 周占位.占位表.find((x) => x.键.startsWith("程英"));
    assert.match(程英.回车提示, /退款检测文件.*退款列表.*cslE4qMbsUH1/);
    const 温青青 = 周占位.占位表.find((x) => x.组 === "温青青组");
    assert.match(温青青.回车提示, /湖南怀化售后.*换货维修登记表/);
    const 真链接 = 周占位.取温青青对接表链接();
    if (真链接) {
      assert.ok(温青青.回车提示.includes(真链接), "温青青提示应带本机配置真链接");
    } else {
      assert.ok(温青青.回车提示.includes("待补链接"), "取不到链接时应只写待补链接");
    }
    // 本机配置在位时真链接应取得到（任务要求从温青青本机配置取）
    assert.ok(真链接 && 真链接.startsWith("https://www.kdocs.cn/l/"), `温青青本机配置链接应可取到，实际：${真链接}`);
  } finally {
    fs.rmSync(临时目录, { recursive: true, force: true });
  }
});

test("上下键在每周页可在真实项与占位行间移动（含发货群行）", () => {
  const 周页 = 总看板TUI.造清单页("每周");
  const 临时目录 = fs.mkdtempSync(path.join(os.tmpdir(), "五页签-上下-"));
  const app = 造app("每周", 0, path.join(临时目录, "f.json"));
  try {
    assert.equal(app.选中, 0);
    for (let i = 0; i < 6; i += 1) 周页.handleKey("down", app);
    assert.equal(app.选中, 6, "连按 6 次 ↓ 应到发货群占位行（真实1+占位6=序号6）");
    周页.handleKey("down", app);
    assert.equal(app.选中, 0, "到底再 ↓ 应绕回真实项首行");
    周页.handleKey("up", app);
    assert.equal(app.选中, 6, "首行 ↑ 应绕回发货群占位行");
  } finally {
    fs.rmSync(临时目录, { recursive: true, force: true });
  }
});

test("两单独菜单：只有标题+占位行，回车不起窗，←→/数字放行框架切页", () => {
  const 期望 = [
    ["探域AI优化", "今日最值得优化的一单：—（功能待补）"],
    ["售前聊天质检", "当日最值得关注的一条售前聊天记录：—（功能待补）"],
  ];
  for (const [标题, 占位文案] of 期望) {
    const 页 = 总看板TUI.造占位页(标题);
    assert.equal(页.title, 标题);
    const 帧 = 去色(页.render({}).join("\n"));
    assert.ok(帧.includes(标题), `单独菜单帧应有标题「${标题}」：${帧}`);
    assert.ok(帧.includes(占位文案), `单独菜单帧应有占位行「${占位文案}」：${帧}`);

    const 记录 = [];
    const app = {
      提示: "",
      requestRender() {},
      起窗函数(叫法) {
        记录.push(叫法);
      },
    };
    assert.equal(页.handleKey("enter", app), true, "回车应被本页吞掉（只提示）");
    assert.deepEqual(记录, [], "单独菜单回车不许起窗");
    assert.match(app.提示, /功能待补/);
    assert.equal(页.handleKey("f6", app), true, "F6 应被吞掉不重跑");
    assert.equal(页.handleKey("right", app), false, "→ 应放行框架切页");
    assert.equal(页.handleKey("left", app), false, "← 应放行框架切页");
    assert.equal(页.handleKey("5", app), false, "数字键应放行框架切页");
  }
  // 框架侧真切页：单独菜单页上数字键放行给框架（清单页数字键是选单快捷键、不在此验）
  const 框架 = 造框架(3);
  框架.page.onEnter && 框架.page.onEnter(框架);
  框架.分发按键("5");
  assert.equal(框架.page.title, "售前聊天质检");
  框架.分发按键("right");
  assert.equal(框架.page.title, "每日", "第五页 → 应绕回第一页每日");
});
