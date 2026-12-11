// issue #900 一键重跑某一项：先跑该项登记的只读命令去后台重抓，成功后再重读产物；
// 只跑这一项、异步不卡界面、失败给真实错误 + 完整日志。
// 跑：node --test 客服工作巡检/tests/重跑.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { EventEmitter } = require("node:events");

const 项目 = path.join(__dirname, "..");
const 重跑 = require("../tui/重跑");
const 重跑命令 = require("../tui/重跑命令");
const 重跑子进程 = require("../tui/重跑子进程.cjs");
const 项详情 = require("../tui/项详情");
const 进度 = require("../tui/进度");

test("#900 待处理数：明细有行＝行数；今天文件在且真 0 条＝0；没有明细才看进度", () => {
  assert.equal(重跑.待处理数({ 文件: "x.json", 行们: [[1], [2], [3]] }, null), 3);
  assert.equal(重跑.待处理数({ 文件: "x.json", 行们: [] }, { 待办数: 9 }), 0, "文件在且 0 条不能被进度数字盖掉");
  assert.equal(重跑.待处理数(null, { 待办数: 2 }), 2);
  assert.equal(重跑.待处理数(null, { 文: "待处理 5 条" }), 5);
  assert.equal(重跑.待处理数(null, { 文: "2/2" }), null);
  assert.equal(重跑.待处理数(null, null), null);
});

test("#900 只登记 3/4/5/6 的只读命令，13 等不许登记", () => {
  const 号们 = Object.keys(重跑命令.命令表).map(Number).sort((a, b) => a - b);
  assert.deepEqual(号们, [3, 4, 5, 6], "多登记/少登记都会让 R 越界");
  assert.deepEqual(重跑命令.违规开关(), [], "命令表里混进了发消息/离线测试开关");
  for (const 号 of 号们) assert.equal(重跑命令.脚本问题(号), "", `#${号} 脚本不存在`);
  assert.equal(重跑命令.有命令(13), false, "13 号是 22号 的跑批，看板不许代跑");
  assert.equal(重跑命令.有命令(15), false);
  assert.match(重跑命令.取命令(6).脚本, /交接表核对\.cjs$/);
  assert.deepEqual(重跑命令.取命令(6).参数, [], "6 号登记交接表核对、无需外带 --json（其内部已调 --json 并落核对结论）");
});

test("#900 子进程输出前面混了别的字，也能从最后一行拿到结果", () => {
  const 得 = 重跑.解析("警告：随便一句\n" + 重跑.标记 + '{"编号":6,"状态":"ok"}\n');
  assert.equal(得.编号, 6);
  assert.equal(重跑.解析("什么都没有"), null);
});

test("#900 错误压成一行且截断，完整内容留给日志", () => {
  assert.equal(重跑.一行("a\n\n b\tc"), "a b c");
  const 长 = 重跑.一行("错".repeat(300), 20);
  assert.equal([...长].length, 20);
  assert.ok(长.endsWith("…"));
});

test("#900 命令成功后才重读产物：待处理数＝注入今日文件行数，且只跑一个编号", async () => {
  // 注入今日文件（去掉活 oracle）：临时目录造今日第 6 项未完结清单，执行器成功后重读应得注入行数，
  //   不依赖生产当日产物是否存在。
  const 目录 = fs.mkdtempSync(path.join(os.tmpdir(), "重跑-6号-"));
  const 今天紧凑 = new Date().toLocaleDateString("sv-SE").replace(/-/g, "");
  const 注入行们 = [
    { 行号: 1, 店铺: "天猫2店", 单号: "A1", 是否已完结: "☐", 登记状态: "未完结", 退回自动检测: "未退回", 结论: "真未退回", 问题描述: "确认货物是否退回" },
    { 行号: 2, 店铺: "京东1店", 单号: "B1", 是否已完结: "☐", 登记状态: "未完结", 退回自动检测: "已退回", 结论: "能勾：京东仓已退回", 问题描述: "确认货物是否退回" },
  ];
  fs.writeFileSync(
    path.join(目录, `售后问题待跟进-未完结-${今天紧凑}.json`),
    JSON.stringify({
      生成时间: new Date().toISOString(),
      表格规模: { 真实数据行: 2 },
      统计: { 已完结: 0, 未完结: 2 },
      未完结清单: 注入行们,
    }),
  );
  const 原目录 = 项详情.来源表["6"].目录;
  项详情.来源表["6"].目录 = 目录;
  let 跑过 = null;
  try {
    const 得 = await 重跑子进程.跑一项(6, {
      执行命令: async (命令) => {
        跑过 = 命令;
        return { 好: true, 码: 0, 出: "假命令：只读跑完\n", 错: "", 用时秒: 1 };
      },
      不记日志: true,
    });
    assert.ok(跑过, "没去跑命令——又退回了只重读本地");
    assert.equal(跑过.编号, 6);
    assert.equal(得.状态, "ok", 得.错);
    assert.equal(得.编号, 6);
    assert.equal(得.项名, "交接跟进表商品退回核对");
    assert.equal(得.待处理数, 注入行们.length, "成功后重读应等于注入今日文件行数");
    assert.equal(得.详情.行数, 注入行们.length, "重读详情行数应等于注入行数");
    assert.ok(得.检测 && 得.检测.状态, "没带产物新鲜度检测结果");
    assert.ok(得.命令 && 得.命令.退出码 === 0, "结果里没带命令的退出码/用时");
  } finally {
    项详情.来源表["6"].目录 = 原目录;
    进度.清一项缓存(6);
    fs.rmSync(目录, { recursive: true, force: true });
  }
});

test("#900 命令失败：不重读、不假装成功，只交真实报错首行", async () => {
  const 得 = await 重跑子进程.跑一项(6, {
    执行命令: async () => ({ 好: false, 码: 1, 出: "", 错: "EROFS: 文件写不了\n第二行细节", 用时秒: 2 }),
    不记日志: true,
  });
  assert.equal(得.状态, "失败");
  assert.match(得.错, /交接表核对\.cjs：EROFS: 文件写不了/);
  assert.doesNotMatch(得.错, /\n/, "界面提示必须是一行");
});

test("#900 命令超时：杀进程树并报超时，迟到的 0 退出码也不许当成功", async () => {
  const 慢脚本 = path.join(os.tmpdir(), `w24-慢命令-${process.pid}.cjs`);
  fs.writeFileSync(慢脚本, "setTimeout(() => process.exit(0), 5000);\n", "utf8");
  try {
    // 只给 300 毫秒：脚本 5 秒后才自己退 0，必须在 300 毫秒就判超时
    const 得 = await 重跑子进程.跑命令({ 脚本: 慢脚本, 参数: [], 编号: 99 }, 300);
    assert.equal(得.好, false, "超时后不能算成功");
    assert.match(得.说明, /超时/);
  } finally {
    fs.rmSync(慢脚本, { force: true });
  }
});

test("#900 有判据但没登记命令（13）：必须失败并说清，不许假装跑过", () => {
  const r = spawnSync(process.execPath, [path.join(项目, "tui", "重跑子进程.cjs"), "13"], {
    cwd: 项目,
    encoding: "utf8",
    timeout: 30000,
  });
  const 得 = 重跑.解析(r.stdout);
  assert.ok(得, `子进程没给结果：stdout=${r.stdout} stderr=${r.stderr}`);
  assert.equal(得.状态, "失败");
  assert.match(得.错, /没登记只读重跑命令/);
});

test("#900 没有判据的编号必须失败并说清原因，不许假装跑过", () => {
  const r = spawnSync(process.execPath, [path.join(项目, "tui", "重跑子进程.cjs"), "999"], {
    cwd: 项目,
    encoding: "utf8",
    timeout: 30000,
  });
  const 得 = 重跑.解析(r.stdout);
  assert.equal(得.状态, "失败");
  assert.match(得.错, /检测表里没有这一项/);
});

test("#900 结果提示格式：已重跑 N 条（HH:MM:SS，数据 HH:MM）", () => {
  assert.equal(
    重跑.结果提示("交接跟进表商品退回核对", {
      好: true,
      待处理数: 2,
      时: "12:34:56",
      详情: { 时间: "2026-12-04 09:49:13" },
    }),
    "已重跑 交接跟进表商品退回核对：2 条（12:34:56，数据 09:49）",
  );
  assert.equal(
    重跑.结果提示("交接跟进表商品退回核对", { 好: true, 待处理数: null, 时: "12:34:56", 详情: null }),
    "已重跑 交接跟进表商品退回核对：—（12:34:56）",
  );
  assert.equal(重跑.结果提示("X", { 好: false, 错: "boom\n第二行" }), "重跑失败：X：boom");
});

test("#900 重跑日志按天落盘，成功/失败都写", () => {
  const 日 = "1999-01-01";
  const 文件 = 重跑.日志路径(日);
  const 备份 = fs.existsSync(文件) ? fs.readFileSync(文件, "utf8") : null;
  try {
    fs.rmSync(文件, { force: true });
    重跑.写日志("OK [6] 试写", 日);
    重跑.写日志("FAIL [6] 试写失败 错：boom", 日);
    const 文 = fs.readFileSync(文件, "utf8");
    assert.match(文, /OK \[6\] 试写/);
    assert.match(文, /FAIL \[6\] 试写失败 错：boom/);
  } finally {
    fs.rmSync(文件, { force: true });
    if (备份 !== null) fs.writeFileSync(文件, 备份, "utf8");
  }
});

test("#900 总览按 R：先显示「连后台重跑」，回来后显示结果；没登记的项直说去哪跑", () => {
  const 共享 = "D:/硅基公司/共享/工具/tui";
  const { TUI应用 } = require(path.join(共享, "tuiApp.js"));
  const TUI = require("../tui/总巡检TUI");
  const 读巡检单 = require("../tui/读巡检单");

  const out = new EventEmitter();
  out.columns = 150;
  out.rows = 45;
  out.帧 = [];
  out.write = (s) => out.帧.push(s);
  const app = new TUI应用({
    title: "t",
    pages: [TUI.造清单页()],
    output: out,
    statusBarProvider: () => ["x"],
  });
  app.running = true;
  app.lastFrameLines = null;
  app.总览 = 读巡检单.读总览();
  app.选中 = 0;
  app.提示 = "";

  // 不真起子进程（那会去后台抓数据，单测不该联网）：只验按键链路和提示格式。
  const 原重跑 = 重跑.重跑一项;
  let 收到 = null;
  try {
    重跑.重跑一项 = (编号, 回调) => {
      收到 = { 编号, 回调 };
      return { 编号, 开始: "00:00:00" };
    };

    const 序6 = app.总览.明细.findIndex((x) => x.编号 === 6);
    assert.ok(序6 >= 0, "样例清单里没有第 6 项");
    app.选中 = 序6;
    app.分发按键("R");
    assert.match(app.提示, /^正在重跑（连后台）：交接跟进表商品退回核对…$/, `按 R 后没立刻提示：${app.提示}`);
    assert.ok(app.重跑中, "没有重跑中的状态标记（连按会叠加）");
    assert.equal(收到.编号, 6, "R 没把选中的编号交给重跑");

    收到.回调({
      好: true,
      编号: 6,
      项名: "交接跟进表商品退回核对",
      待处理数: 2,
      时: "12:34:56",
      详情: { 时间: "2026-12-04 09:49:13" },
      进度: null,
    });
    assert.equal(app.提示, "已重跑 交接跟进表商品退回核对：2 条（12:34:56，数据 09:49）");

    // 13 号没登记：不许再起子进程，必须直说没登记、不代跑。
    //   2026-12-10 删13详情页棒删净 13 的子 TUI 引导（界面清单不再登记 22 号窗），
    //   F6 提示由「要在 22号 里重跑」收为通用口径——路径保留（不假装跑过），措辞不再领去已砍的窗。
    收到 = null;
    const 序13 = app.总览.明细.findIndex((x) => x.编号 === 13);
    assert.ok(序13 >= 0, "样例清单里没有第 13 项");
    app.选中 = 序13;
    app.分发按键("R");
    assert.equal(收到, null, "没登记的项也起了重跑子进程＝假装跑过");
    assert.match(app.提示, /没登记只读重跑命令，看板不代跑/, app.提示);
    assert.ok(!app.重跑中, "没登记的项不该留「重跑中」状态");
  } finally {
    重跑.重跑一项 = 原重跑;
  }
});

test("#900 键位说明行必须写上 F6（老板要知道按哪个键）", () => {
  const TUI = require("../tui/总巡检TUI");
  const 页 = TUI.造清单页();
  assert.match(String(页.footer()), /F6 重跑这一项/);
});
