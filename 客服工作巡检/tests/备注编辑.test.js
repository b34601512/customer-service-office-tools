// #911（老板 2026-12-04）：「这里的备注要按照后台售后服务单漏处理检查的备注……的同一套引擎，
//   而不是打开记事本」。所以这组测试盯三件事：
//   ① 字形光标/删除真的按「字」走（中文整字、emoji 不被切一半）；
//   ② 逐字输入、左移删除、bracketed paste 三条路都能把正文原样落盘；
//   ③ 落盘位置与字段一个字没漂，且工程里不再有任何外部编辑器入口。
// 2026-12-10 首页项级备注已删（问题改记 GitHub issue）：②里原四条项级用例删除，
//   改为守卫断言「首页 F2/F3/n/v/F10 无动作、渲染无残段、F7/F8/F4 照常」；
//   粘贴与真帧样本改走明细页单据备注路径（同一套共享写弹窗引擎，仍在用）。
// 跑：node --test 客服工作巡检/tests/备注编辑.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { EventEmitter } = require("node:events");

// 必须在 require 单据备注 之前指临时目录（记录目录是模块加载时读的）
const 临时根 = fs.mkdtempSync(path.join(os.tmpdir(), "备注编辑-test-"));
process.env.XUNJIAN_RECORDS = 临时根;

const 共享 = "D:/硅基公司/共享/工具/tui";
const { TUI应用 } = require(path.join(共享, "tuiApp.js"));
const { 显示宽度 } = require(path.join(共享, "width.js"));

const 项目根 = path.join(__dirname, "..");
const 编辑 = require("../tui/编辑");
const 写弹窗 = require("../tui/写弹窗");
const 粘贴 = require("../tui/粘贴");
const 单据备注 = require("../tui/单据备注");
const 总看板 = require("../tui/总巡检TUI");
const { 造明细页 } = require("../tui/明细TUI");

const 去色 = (文本) => String(文本).replace(/\x1b\[[0-9;]*m/g, "");

// ── ① 纯计算：字形光标 ───────────────────────────────────────────────
test("#911 删前按字形走：中文整字、ZWJ emoji 不被切半", () => {
  assert.deepEqual(编辑.字形们("退货已退"), ["退", "货", "已", "退"]);
  assert.deepEqual(编辑.字形们("👨‍👩‍👧好"), ["👨‍👩‍👧", "好"]);
  // 光标左移两格到「货」后面 → Backspace 删的是「货」这个整字
  const 移 = 编辑.移动光标("退货已退", 4, "left");
  assert.equal(移, 3);
  assert.equal(编辑.移动光标("退货已退", 移, "left"), 2);
  const 删 = 编辑.删前("退货已退", 2);
  assert.equal(删.文本, "退已退");
  assert.equal(删.光标, 1);
  // 光标在最前面：什么都不删，也不越界
  assert.deepEqual(编辑.删前("退货", 0), { 文本: "退货", 光标: 0 });
  // Delete 删光标处那个字，光标不动
  assert.deepEqual(编辑.删后("退货已退", 1), { 文本: "退已退", 光标: 1 });
  // emoji 整体删掉，不留下半个代理对
  assert.equal(编辑.删前("👨‍👩‍👧好", 1).文本, "好");
});

test("#911 折行按显示宽度（中文算 2）：长行拆开、显式换行保留", () => {
  const { 行们 } = 编辑.布局("一二三四五六\n后一行", 10);
  assert.deepEqual(
    行们.map((x) => x.段),
    ["一二三四五", "六", "后一行"],
  );
  assert.equal(行们[0].换行, false);
  assert.equal(行们[1].换行, true); // 显式换行保留
  // 光标落在满宽行尾时单独补一行放光标，避免撑破弹窗右边框
  const 渲染 = 编辑.渲染行们("一二三四五", 10, 5);
  assert.equal(渲染.行们.length, 2);
  assert.equal(渲染.行们[1].光标列, 0);
  for (const 行 of 渲染.行们) assert.ok(显示宽度(行.段) <= 10);
});

test("#911 粘贴归一：\\r\\n、\\r 全变 \\n，正文一个字不动", () => {
  assert.equal(编辑.归一粘贴("第一行\r\n第二行"), "第一行\n第二行");
  assert.equal(编辑.归一粘贴("a\rb\nc\r\nd"), "a\nb\nc\nd");
  assert.equal(编辑.归一粘贴("没有换行"), "没有换行");
  // 插到光标处：光标落在插入内容之后
  const 新 = 编辑.插入文本("甲乙", 1, "丙丁");
  assert.deepEqual(新, { 文本: "甲丙丁乙", 光标: 3 });
});

// ── ② 首页项级备注已删（2026-12-10）：守卫——F2/F3 无动作、渲染无残段、F7/F8/F4 照常 ──
function 造清单app() {
  const app = {
    选中: 0,
    提示: "",
    columns: 140,
    rows: 50,
    contentHeight: 41,
    画了: 0,
    requestRender() {
      this.画了 += 1;
    },
  };
  app.总览 = require("../tui/读巡检单").读总览();
  return app;
}

test("砍首页备注引擎：清单页 F2/F3/n/v/F10 无动作无弹窗，渲染与页脚无项级备注残段", () => {
  const 页 = 总看板.造清单页();
  const app = 造清单app();
  const 项 = app.总览.明细[0];
  assert.ok(项, "样例清单没有项");
  // 直注入旧字段样本：即使数据对象还带着已删字段，渲染也不许把它画出来（防残段复活）
  项.老板备注 = { 状态: "开", 写于: "09:00", 文本: "不应显示的项备注XYZ" };
  const 帧文 = 页.render(app).map(去色).join("\n");
  assert.ok(!帧文.includes("不应显示的项备注XYZ"), "任务行还画着项级备注残段");
  assert.ok(!帧文.includes("【你的备注】"), "首页还画着老板备注段");
  const 脚 = 去色(页.footer(app));
  assert.ok(!脚.includes("F2 写备注") && !脚.includes("F3 看备注"), `页脚还留 F2/F3 备注文案：${脚}`);
  assert.match(脚, /F7 要我做/);
  assert.match(脚, /F8 处理完了/);
  for (const 键名 of ["f2", "f3", "n", "v", "f10"]) {
    assert.doesNotThrow(() => 页.handleKey(键名, app), `${键名} 按了报错`);
    assert.ok(!app.弹窗, `${键名} 还打开弹窗（项级备注入口没删净）`);
  }
});

test("砍首页备注引擎后回归：F7/F8 照常切换、F4 明细弹窗无备注段且弹窗内 F2/F3 不穿透", () => {
  const 页 = 总看板.造清单页();
  const app = 造清单app();
  const 要我做 = require("../tui/要我做");
  const 手工完成 = require("../tui/手工完成");
  const 日 = require("../tui/读巡检单").今天();
  const 文件们 = [要我做.文件路径(日), 手工完成.文件路径(日)];
  const 备份们 = 文件们.map((p) => (fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null));
  try {
    const 项 = app.总览.明细[0];
    app.选中 = 0;
    const 前要 = 要我做.有条(项.编号);
    页.handleKey("f7", app);
    assert.equal(要我做.有条(项.编号), !前要, "F7 没切换要我做标记");
    assert.match(String(app.提示), 前要 ? /已取消/ : /已标/);
    页.handleKey("f7", app);
    assert.equal(要我做.有条(项.编号), 前要, "F7 再按应回滚要我做标记");

    const 前完 = Boolean(手工完成.取(项.编号, 日));
    app.总览 = require("../tui/读巡检单").读总览();
    页.handleKey("f8", app);
    assert.equal(Boolean(手工完成.取(项.编号, 日)), !前完, "F8 没切换手工完成标记");
    页.handleKey("f8", app);
    assert.equal(Boolean(手工完成.取(项.编号, 日)), 前完, "F8 再按应回滚手工完成标记");

    // F4 明细弹窗：选不在无详情短路表（3/4/5/6/13/17）的项
    app.总览 = require("../tui/读巡检单").读总览();
    const 序 = app.总览.明细.findIndex((x) => ![3, 4, 5, 6, 13, 17].includes(Number(x.编号)));
    assert.ok(序 >= 0, "找不到可弹明细弹窗的样本项");
    app.选中 = 序;
    app.总览.明细[序].老板备注 = { 状态: "开", 写于: "09:00", 文本: "不应显示的项备注XYZ" };
    页.handleKey("f4", app);
    assert.ok(app.弹窗 && app.弹窗.种 === "明细", "F4 没打开明细弹窗");
    const 弹窗文 = 页.render(app).map(去色).join("\n");
    assert.match(弹窗文, /Esc\/F4 关闭/);
    assert.ok(!弹窗文.includes("【你的备注】") && !弹窗文.includes("不应显示的项备注XYZ"), "F4 明细弹窗还画着项级备注残段");
    assert.ok(!弹窗文.includes("F2 写备注") && !弹窗文.includes("F3 看备注"), "F4 明细弹窗还留 F2/F3 备注文案");
    for (const 键名 of ["f2", "f3", "n", "v", "f9", "c"]) {
      页.handleKey(键名, app);
      assert.ok(app.弹窗 && app.弹窗.种 === "明细", `弹窗内 ${键名} 穿透/切换了弹窗（项级备注入口残留）`);
      assert.equal(app.选中, 序, `弹窗内 ${键名} 改了清单选中`);
    }
    页.handleKey("escape", app);
    assert.equal(app.弹窗, null, "Esc 没关明细弹窗");
  } finally {
    文件们.forEach((p, i) => {
      if (备份们[i] === null) {
        try {
          fs.unlinkSync(p);
        } catch {}
      } else fs.writeFileSync(p, 备份们[i], "utf8");
    });
  }
});

// ── ③ 单据备注：左移两格 Backspace 删整字 → 落盘 ────────────────────
const 假详情 = {
  编号: 6,
  标题: "交接跟进表商品退回核对",
  列头: [
    { 文: "行号", 宽: 6 },
    { 文: "店铺", 宽: 12 },
    { 文: "单号", 宽: 22 },
    { 文: "问题描述", 宽: 20 },
  ],
  行们: [["2340", "天猫2店", "ORDER-E", "确认货物是否退回"]],
  说明: "",
  来源注: "",
};

function 造明细app() {
  const app = { 选中: 0, columns: 130, contentHeight: 30, 提示: "", requestRender() {} };
  const 页 = 造明细页({ 标题: 假详情.标题, 取数据: () => 假详情 });
  return { app, 页 };
}

test("#911 单据备注：左移两格再 Backspace，删的是光标左边那个整字", () => {
  const { app, 页 } = 造明细app();
  assert.equal(页.handleKey("n", app), true, "n 没被明细页接住");
  assert.ok(app.单据写, "n 没打开写单据备注弹窗");

  for (const 字 of "退货已退") 页.handleKey(字, app);
  assert.equal(app.单据写.缓冲, "退货已退");
  页.handleKey("left", app);
  页.handleKey("left", app);
  页.handleKey("backspace", app);
  assert.equal(app.单据写.缓冲, "退已退", "Backspace 没删掉光标左边那个整字");

  页.handleKey("ctrl-s", app);
  assert.equal(app.单据写, null, "Ctrl+S 后弹窗没关");
  assert.match(String(app.明细提示), /备注已存/);
  const 条 = 单据备注.取(6, "ORDER-E");
  assert.ok(条, "单据备注没落盘");
  assert.equal(条.文本, "退已退");
  // 键与字段名完全没变
  const 盘 = JSON.parse(fs.readFileSync(单据备注.文件路径(), "utf8"));
  assert.deepEqual(Object.keys(盘), ["6|ORDER-E"]);
  assert.deepEqual(Object.keys(盘["6|ORDER-E"]).sort(), ["写于", "对话", "文本", "状态"].sort());
});

test("#911 单据备注：弹窗开着时 ↑↓←→/Esc 不再穿透去动表格行或退详情", () => {
  const { app, 页 } = 造明细app();
  页.handleKey("n", app);
  const 行 = app.选中;
  页.handleKey("down", app);
  页.handleKey("up", app);
  assert.equal(app.选中, 行, "弹窗开着时方向键穿透到了表格选中行");
  assert.ok(app.单据写, "方向键把弹窗弄没了");
  页.handleKey("escape", app);
  assert.equal(app.单据写, null);
  assert.equal(app.单据看, null, "Esc 在弹窗里被当成了别的动作");
});

// ── ④ bracketed paste：整段进来，不被拆成一个个 Enter ────────────────
function 造假终端({ columns = 140, rows = 50 } = {}) {
  const out = new EventEmitter();
  out.columns = columns;
  out.rows = rows;
  out.帧 = [];
  out.write = (s) => out.帧.push(s);
  return out;
}

test("#911 bracketed paste：\"第一行\\r\\n第二行\" 整段插入，落盘两行且没有 \\r（样本改走明细页单据备注）", () => {
  const out = 造假终端();
  const app = new TUI应用({
    title: "x",
    pages: [造明细页({ 标题: 假详情.标题, 取数据: () => 假详情 })],
    output: out,
    statusBarProvider: () => ["x"],
  });
  app.running = true;
  app.lastFrameLines = null;
  app.选中 = 0;
  app.requestRender = () => {};

  // 从空单据备注开始（前面用例可能给这单写过），弹窗才不会带着旧文打开
  单据备注.设(6, "ORDER-E", "");
  粘贴.装(app);
  // 终端真的收到了「支持 bracketed paste」的开关
  assert.ok(out.帧.join("").includes("\x1b[?2004h"), "没让终端开 bracketed paste");

  app.分发按键("n");
  assert.ok(app.单据写, "n 没打开写单据备注弹窗");

  app.消费输入(Buffer.from("\x1b[200~第一行\r\n第二行\x1b[201~", "utf8"));
  assert.equal(app.单据写.缓冲, "第一行\n第二行", `粘贴没整段插入：${JSON.stringify(app.单据写.缓冲)}`);
  assert.ok(!app.单据写.缓冲.includes("\r"), "缓冲里还留着 \\r");

  app.消费输入(Buffer.from("\x13", "utf8")); // Ctrl+S
  assert.equal(app.单据写, null, "Ctrl+S 没保存");
  const 条 = 单据备注.取(6, "ORDER-E");
  assert.ok(条, "粘贴的单据备注没落盘");
  assert.equal(条.文本, "第一行\n第二行");
  assert.ok(!条.文本.includes("\r"), "落盘正文里还有 \\r");
});

test("#911 没有 bracketed paste 标记的终端：一块里带换行也算粘贴", () => {
  const out = 造假终端();
  const app = new TUI应用({ title: "x", pages: [造明细页({ 标题: 假详情.标题, 取数据: () => 假详情 })], output: out });
  app.running = true;
  app.选中 = 0;
  app.requestRender = () => {};
  单据备注.设(6, "ORDER-E", "");
  粘贴.装(app);
  app.分发按键("n");
  app.消费输入(Buffer.from("第三行\r\n第四行", "utf8"));
  assert.equal(app.单据写.缓冲, "第三行\n第四行");
  // 单按 Ctrl+S（\x13）保存；单按 Enter 的 "\r" 不能被当成粘贴
  app.消费输入(Buffer.from("\x13", "utf8"));
  assert.equal(app.单据写, null);
});

test("#911 详情页里写单据备注：Esc/← 先归弹窗，不退出详情", () => {
  const app = {
    columns: 140,
    contentHeight: 41,
    提示: "",
    选中: 0,
    详情: { ...假详情 },
    requestRender() {},
  };
  const 页 = 总看板.造清单页();
  assert.equal(页.handleKey("n", app), true, "详情页里 n 没被接住");
  assert.ok(app.单据写, "详情页里 n 没打开写单据备注弹窗");
  const 原文 = app.单据写.缓冲;
  const 盘前 = 单据备注.取(6, "ORDER-E");
  for (const 字 of "详情页里写的") 页.handleKey(字, app);
  assert.equal(app.单据写.缓冲, 原文 + "详情页里写的");

  页.handleKey("escape", app);
  assert.equal(app.单据写, null, "Esc 没收起弹窗");
  assert.ok(app.详情, "Esc 在弹窗里却把详情页退了");
  assert.deepEqual(单据备注.取(6, "ORDER-E"), 盘前, "Esc 取消却改了盘上的备注");
  页.handleKey("escape", app);
  assert.equal(app.详情, null, "弹窗关了以后再按 Esc 才该退详情");
});

// ── ⑤ 140×50 离屏真帧：单据写弹窗里看得见「写单据备注」和光标（样本改走明细页） ──
test("#911 离屏真帧 140×50：写单据备注弹窗带反色光标，整帧不超宽", () => {
  const out = 造假终端({ columns: 140, rows: 50 });
  const app = new TUI应用({
    title: "x",
    pages: [造明细页({ 标题: 假详情.标题, 取数据: () => 假详情 })],
    output: out,
    statusBarProvider: () => ["x"],
  });
  app.running = true;
  app.lastFrameLines = null;
  app.选中 = 0;
  app.requestRender = () => {};
  单据备注.设(6, "ORDER-E", "");

  app.分发按键("n");
  for (const 字 of "这单货退回了没") app.分发按键(字);
  app.render();

  const 帧 = out.帧.join("").split(/\r?\n/);
  for (const 行 of 帧) assert.ok(显示宽度(去色(行)) <= 140, `真帧超宽：${去色(行)}`);
  const 文字 = 帧.map(去色).join("\n");
  assert.match(文字, /写单据备注 · ORDER-E/, "真帧里没有「写单据备注」弹窗");
  assert.match(文字, /这单货退回了没/, "真帧里看不到刚打的字");
  const 弹窗行 = 帧.find((x) => x.includes("\x1b[7m") && x.includes("这单货退回了没"));
  assert.ok(弹窗行, "真帧里没有反色光标格（光标没画出来）");
});

// ── ⑥ 守卫：工程里不许再有外部编辑器入口 ────────────────────────────
test("#911 守卫：客服工作巡检/ 下没有任何外部编辑器入口（字面量拼出来测，避免自匹配）", () => {
  const 针 = ["note", "pad"].join("");
  const 命中 = [];
  const 走 = (目录) => {
    for (const 名 of fs.readdirSync(目录)) {
      if (名 === "node_modules" || 名 === "runtime") continue;
      const 全 = path.join(目录, 名);
      const 状 = fs.statSync(全);
      if (状.isDirectory()) {
        走(全);
        continue;
      }
      if (!/\.(js|cjs|mjs|json|md|bat|cmd|ps1|txt)$/i.test(名)) continue;
      const 文 = fs.readFileSync(全, "utf8");
      if (文.toLowerCase().includes(针)) 命中.push(path.relative(项目根, 全));
    }
  };
  走(项目根);
  assert.deepEqual(命中, [], `还有外部编辑器入口：${命中.join("、")}`);
});

test("#911 写弹窗模块只做编辑：存盘交给调用方注入（数据真源不在弹窗里）", () => {
  let 收到 = "";
  const 弹 = 写弹窗.开({ 名: "x", 存: (正文) => ((收到 = 正文), "ok") });
  写弹窗.处理键("中", 弹, { 内宽: 20 });
  写弹窗.处理键("文", 弹, { 内宽: 20 });
  const 果 = 写弹窗.处理键("ctrl-s", 弹, { 内宽: 20 });
  assert.equal(收到, "中文");
  assert.equal(果.关了, true);
  assert.equal(果.提示, "ok");
  // 存盘抛错时不关窗（老板写的字不能因为一次写盘失败就没了）
  const 错弹 = 写弹窗.开({ 名: "y", 存: () => { throw new Error("盘满了"); } });
  错弹.缓冲 = "别丢";
  const 错果 = 写弹窗.处理键("ctrl-s", 错弹, { 内宽: 20 });
  assert.equal(错果.关了, false);
  assert.match(错果.提示, /没存上.*盘满了/);
});

test.after(() => {
  fs.rmSync(临时根, { recursive: true, force: true });
});
