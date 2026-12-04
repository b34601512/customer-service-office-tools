// 客服工作巡检·总看板 TUI —— 总指挥部：一张带网格线的总表，监控客服全部项目的情况
//
// 形态（黎路遥 2026-12-02 11:5x 定稿，改了三轮口径，最终就这一版）：
//   · 第一列「完成」就是结果（✔ 已跑完 / ⏳ 进行中 / ☐ 未跑 / ✘ 有问题），不再单列「今天结果」；
//   · 「进度」拉宽、完整显示、画进度条（实心 █ + 淡底 ░，照 1号 buildBar 的写法），不许截断；
//   · 没有「数据新鲜度」「明细」列——这页是看板/指挥部，不是放明细的地方；
//   · 订单级明细点进去看：回车打开对应专项 TUI；
//   · 要有动画：进行中 ⏳ 呼吸、进度条扫光、总进度条流动（这页要像指挥部在跑）。
//
// 界面对照只在 ./界面清单.js、进度取数只在 ./进度.js。只读：不跑巡检、不打勾、不发消息。
const path = require("node:path");
const { spawn } = require("node:child_process");

const 共享 = "D:/硅基公司/共享/工具/tui";
const { TUI应用 } = require(path.join(共享, "tuiApp.js"));
const { 着色, 着色底 } = require(path.join(共享, "ansi.js"));
const { 适配宽度, 显示宽度, 右侧补齐, 截断 } = require(path.join(共享, "width.js"));
const { 读总览, 今天 } = require("./读巡检单");
const { 取界面 } = require("./界面清单");
const { 取进度, 清缓存 } = require("./进度");
const 要我做 = require("./要我做");
const 手工完成 = require("./手工完成");
const 备注 = require("./备注");
const { 取详情, 有编号: 有详情 } = require("./项详情");

const 起TUI = "D:/桌面/木婉清/工具/起TUI.cjs";
const 换行 = /\r?\n/;
const 线 = { 横: "─", 竖: "│", 上左: "┌", 上右: "┐", 下左: "└", 下右: "┘", 上中: "┬", 下中: "┴", 左中: "├", 右中: "┤", 中: "┼" };

// 起窗一律异步：spawnSync 等 WMI 起窗要 1~5 秒，同步跑界面就僵一次（2026-12-01 实测「按钮没反应」）
function 起一个(叫法, 回调) {
  const 子 = spawn(process.execPath, [起TUI, "--起", 叫法], { stdio: ["ignore", "pipe", "pipe"] });
  let 文本 = "";
  子.stdout.on("data", (d) => (文本 += d));
  子.stderr.on("data", (d) => (文本 += d));
  子.on("close", (码) => {
    const 行们 = 文本.split(换行).filter(Boolean);
    const 关键 = 行们.find((x) => /起好了|已经在跑|拦住|没起|✗|失败|没认出来/.test(x)) || 行们[行们.length - 1] || "(无输出)";
    if (typeof 回调 === "function") 回调({ 码, 话: 关键.trim() });
  });
  return { 码: null, 话: "已发出开窗请求…" };
}

// 列宽自适应：序列号 | 完成 | 任务（老板 2026-12-02 13:5x：砍掉「号」，只留序列号一个号，
// 以后说「巡检清单第 N 项」就是指这个序列号，不再有两个号对不上）
function 算列宽(总宽) {
  // 黎路遥 issue #869：「完成这个列改成就是跑没有跑完，加一列」
  //   —— 勾只表示「这个项目今天跑了没有」，跑出什么结果另放一列，不再混在一起。
  const 表格宽 = Math.max(48, 总宽 - 2);
  const 序 = 6;
  const 标 = 6;
  const 结果 = 6;  // 首页只放一个符号（黎路遥 2026-12-02 18:0x：明细显示不完，首页只留符号，按 i 弹窗看详情）
  const 格 = 3;
  const 列数 = 4;
  const 余 = 表格宽 - 格 * 列数 - 1 - 序 - 标 - 结果;
  const 名 = Math.max(20, 余);
  return { 序, 标, 结果, 名, 列数 };
}

// 序列号就是快捷键：第 1~9 项按 1~9，第 10 项按 0，第 11 项起按 a/b/c…
function 项按键(i) {
  if (i < 9) return String(i + 1);
  if (i === 9) return "0";
  if (i < 36) return String.fromCharCode(97 + i - 10);
  return "·";
}

function 横线(列宽们, 左, 中, 右) {
  return 左 + 列宽们.map((w) => 线.横.repeat(w + 2)).join(中) + 右;
}

function 居中(文, 宽) {
  const 差 = 宽 - 显示宽度(文);
  if (差 <= 0) return 文;
  const 左 = Math.floor(差 / 2);
  return " ".repeat(左) + 文 + " ".repeat(差 - 左);
}

// 单元有两种写法：{文,色,对齐}（整格一色）或 {段:[{文,色}...]}（一格多色，进度条用）。
// 两种都要能算宽度、能对齐、能被选中行反色。
function 单元纯文(单元) {
  if (单元 && Array.isArray(单元.段)) return 单元.段.map((s) => s.文).join("");
  return 单元 && 单元.文 !== undefined ? 单元.文 : 单元 ?? "";
}

// 注意：适配宽度() 返回的字符串**已经补齐到列宽**（width.js:117 起）。
//   所以不能再用「宽 - 显示宽度(适配宽度(...))」算补格——那永远是 0，
//   结果段模式的行右边框会跑到文字后面（老板 2026-12-02 13:44 截图就是这个）。
function _分配空格(对齐, 补) {
  const 左 = 对齐 === "right" ? 补 : 对齐 === "center" ? Math.floor(补 / 2) : 0;
  return { 左, 右: 补 - 左 };
}

function 单元渲染(单元, 宽) {
  const 原 = 单元纯文(单元);
  const 对齐 = (单元 && 单元.对齐) || "left";
  if (单元 && Array.isArray(单元.段) && 显示宽度(原) <= 宽) {
    const { 左, 右 } = _分配空格(对齐, 宽 - 显示宽度(原));
    const 内 = 单元.段.map((s) => (s.色 ? 着色(s.文, s.色) : s.文)).join("");
    return " ".repeat(左) + 内 + " ".repeat(右);
  }
  const 纯 = 显示宽度(原) > 宽 ? 截断(原, 宽) : 原;
  const { 左, 右 } = _分配空格(对齐, Math.max(0, 宽 - 显示宽度(纯)));
  const 体 = 单元 && 单元.色 ? 着色(纯, 单元.色) : 纯;
  return " ".repeat(左) + 体 + " ".repeat(右);
}

// 纯文渲染（选中行用）：保留对齐，不带任何颜色，好让整行反色成一块干净的白底。
// 带颜色的单元直接反色会被段内 ANSI 重置打碎——2026-12-02 老板截图就是这么花的。
function 单元纯渲染(单元, 宽) {
  const 原 = 单元纯文(单元);
  const 文 = 显示宽度(原) > 宽 ? 截断(原, 宽) : 原;
  const 对齐 = (单元 && 单元.对齐) || "left";
  const { 左, 右 } = _分配空格(对齐, Math.max(0, 宽 - 显示宽度(文)));
  return " ".repeat(左) + 文 + " ".repeat(右);
}

// 灰字里的数字：非 0 标红（老板 2026-12-02 13:44：未完成的数字要红），0 保持灰。
function 数字段(文本) {
  const 段 = [];
  // 两种数字两种判法（老板 2026-12-02 14:3x 定）：
  //   比例 a/b —— 满格（3/3、14/14）＝做完了＝绿；没满＝红；
  //   单个计数 —— 0 条＝没事＝绿；非 0＝要人去处理＝红。
  const 正则 = /(\d+)\/(\d+)|(\d+)/g;
  let 上 = 0;
  let 匹配;
  while ((匹配 = 正则.exec(文本))) {
    if (匹配.index > 上) 段.push({ 文: 文本.slice(上, 匹配.index), 色: "white" });
    if (匹配[1] !== undefined) {
      const 满 = Number(匹配[1]) >= Number(匹配[2]);
      段.push({ 文: 匹配[0], 色: 满 ? "brightGreen" : "brightRed" });
    } else {
      段.push({ 文: 匹配[3], 色: Number(匹配[3]) > 0 ? "brightRed" : "brightGreen" });
    }
    上 = 匹配.index + 匹配[0].length;
  }
  if (上 < 文本.length) 段.push({ 文: 文本.slice(上), 色: "white" });
  return 段.length ? 段 : [{ 文: 文本, 色: "white" }];
}

function 表格行(列宽们, 单元们, 纯文 = false) {
  const 各段 = 单元们.map((c, i) => " " + (纯文 ? 单元纯渲染(c, 列宽们[i]) : 单元渲染(c, 列宽们[i])) + " ");
  return 线.竖 + 各段.join(线.竖) + 线.竖;
}

// 进度条：实心 █ + 淡底 ░（照 1号 reports.js 的 buildBar）；满格亮绿、未满绿、一点没动的暗灰。
// 不加常驻动画（黎路遥 2026-12-02：只在真变化时才动）——条是静的，
// 变了的那一行由调用方传 闪=true，整条提亮 1.5 秒再回到常态。
function 画条(分, 母, 宽, 闪, 满色) {
  const 比 = 母 > 0 ? Math.max(0, Math.min(1, 分 / 母)) : 0;
  const 实 = Math.round(比 * 宽);
  const 段 = [];
  const 色 = 闪 ? "brightWhite" : 满色;
  for (let i = 0; i < 宽; i += 1) {
    if (i < 实) 段.push({ 文: "█", 色 });
    else 段.push({ 文: "░", 色: "brightWhite" }); // 底色用亮白：gray 太暗，看不出还差多少（老板 2026-12-02 13:4x）
  }
  return 段;
}

// 备注弹窗：盖在清单上面（老板 issue #871 要的「弹窗TUI效果」）。
// 只读——写还是靠 n 起记事本（TUI 里中文输入法打不出来）。
// 把弹窗叠到主界面上：底层整屏变暗（dim），弹窗行居中覆盖、实色背景（老板 2026-12-02 18:2x 要的模态效果）。
// 这是 TUI 弹窗的本质：不新开窗口，就在同一块字符画布上「盖一层」。
// ── 弹窗骨架（黎路遥 issue #872 规格，2026-12-02）
//   宽度＝终端 80%（至少 60）｜水平垂直居中｜双线边框｜实色底｜1 格内边距
//   自动折行（按显示宽度，中文算 2）｜右侧＋底部 1 格纯黑阴影｜底层整屏 Dim
const 弹窗宽比 = 0.8;

function 折行(文本, 每行宽) {
  // 按**显示宽度**折行：中文/全角算 2，ASCII 算 1，绝不按字符数切（否则中文行必溢出右边框）
  const 行们 = [];
  let 当前 = "";
  let 宽 = 0;
  for (const 字 of String(文本)) {
    const 字宽 = 显示宽度(字);
    if (宽 + 字宽 > 每行宽 && 当前) {
      行们.push(当前);
      当前 = 字;
      宽 = 字宽;
    } else {
      当前 += 字;
      宽 += 字宽;
    }
  }
  行们.push(当前);
  return 行们.length ? 行们 : [""];
}

// 画一个符合 #872 规格的弹窗框，正文由 塞() 一行行喂进去
function 造弹窗(app宽, 标题) {
  const 总宽 = Math.max(60, Math.floor(app宽 * 弹窗宽比));
  const 内宽 = 总宽 - 4; // 左右边框 1 + 内边距 1
  const 行们 = [];
  const 双 = (左, 中, 右) => 左 + "═".repeat(内宽 + 2) + 右;
  const 单 = (左, 中, 右) => 左 + "─".repeat(内宽 + 2) + 右;
  // 一行框内内容：║ + 空格(padding) + 正文补齐 + 空格(padding) + ║
  const 框行 = (正文, 色) => {
    const 补齐 = Math.max(0, 内宽 - 显示宽度(正文));
    return 着色底("║", "brightCyan", "bgDark") + 着色底(" ", "brightWhite", "bgDark") + 着色底(正文, 色 || "brightWhite", "bgDark") + 着色底(" ".repeat(补齐), "brightWhite", "bgDark") + 着色底(" ", "brightWhite", "bgDark") + 着色底("║", "brightCyan", "bgDark");
  };
  return {
    内宽,
    行们,
    双,
    单,
    框行,
    塞: (文, 色) => {
      // 自动折行：一段长文拆成多行，每行都不超内宽（#872 硬要求）
      for (const 段 of 折行(文, 内宽)) {
        行们.push(着色底("║", "brightCyan", "bgDark") + 着色底(" ", "brightWhite", "bgDark") + 着色底(段 + " ".repeat(Math.max(0, 内宽 - 显示宽度(段))), 色 || "brightWhite", "bgDark") + 着色底(" ", "brightWhite", "bgDark") + 着色底("║", "brightCyan", "bgDark"));
      }
    },
    框: (文, 色) => 行们.push(框行(文, 色)),
    线: (型) => 行们.push(着色底(型 === "双" ? 双("╠", "╬", "╣") : 单("╟", "┼", "╢"), "brightCyan", "bgDark")),
    完成: () => 行们.push(着色底(双("╚", "╩", "╝"), "brightCyan", "bgDark")),
  };
}

// 叠加到主界面：底层整屏 Dim + 弹窗居中 + 右侧/底部 1 格纯黑阴影（悬浮感）
function 叠加弹窗(底层们, 弹窗们, 总宽) {
  if (!弹窗们 || !弹窗们.length) return 底层们;
  const 底 = 底层们.map((行) => 着色(行, "dim"));
  const 起 = Math.max(0, Math.floor((底.length - 弹窗们.length - 1) / 2)); // -1 给底部阴影留位
  const 弹宽 = Math.max(...弹窗们.map((行) => 显示宽度(行)));
  const 左 = Math.max(0, Math.floor((总宽 - 弹宽) / 2));
  // issue #877（黎路遥截图 + Gemini 分析）三个视觉 bug：
  //   a) 弹窗左侧的定位空格之前跟正文一起上了深蓝底色 → 深蓝从左铺到屏幕最左。
  //      定位空格必须**不带底色**，底色只填在边框内部。
  //   b) 阴影原来是 48;5;250（亮灰），在深色主题上看着像白边，不是阴影。改纯深黑 232。
  //   c) 底部阴影原来从弹窗左边界开始画；对齐到「左边框 +1」，才不会在左下角拖一条尾巴。
  const 影 = (s) => `[48;5;232m${s}[0m`;
  const 结果 = 底.slice();
  for (let i = 0; i < 弹窗们.length; i += 1) {
    const 位 = 起 + i;
    if (位 >= 结果.length) 结果.push("");
    结果[位] = " ".repeat(左) + 着色(弹窗们[i], "bgDark") + 影(" ");
  }
  const 影位 = 起 + 弹窗们.length;
  if (影位 < 结果.length + 1) 结果[影位] = " ".repeat(左 + 1) + 影(" ".repeat(Math.max(0, Math.min(总宽 - 左 - 1, 弹宽))));
  return 结果;
}

function 画明细弹窗(app, app宽) {
  const 弹 = app.弹窗;
  const 项 = 弹.项;
  const 窗 = 造弹窗(app宽, 项.名);
  窗.行们.push(着色底(窗.双("╔", "╦", "╗"), "brightCyan", "bgDark"));
  窗.框(`第 ${项.位置 || 项.编号} 项 · ${项.名}`, "brightWhite");
  窗.线("双");
  窗.塞(`跑完：${项.程序完 ? "是" : 项.手工 ? "你手工标了" : "没有"}　${项.手工 ? "（人工标 " + (项.手工.标于 || "") + "）" : ""}`, 项.完 ? "brightGreen" : "brightRed");
  const 界面 = 取界面(项.编号);
  窗.塞(`界面：${界面 ? 界面.名 : "没有独立界面，结果只落巡检单"}`, "brightCyan");
  窗.线("单");
  窗.框("【今天的实况】", "brightYellow");
  const 实况 = String(项.备注 || 取进度(项.编号)?.说明 || "");
  窗.塞(实况 || "（程序没回写实况）", "brightWhite");
  if (项.老板备注) {
    窗.线("单");
    窗.框(`【你的备注】${项.老板备注.状态 || ""} ${项.老板备注.写于 || ""}`, "brightCyan");
    窗.塞(项.老板备注.文本 || "", "brightWhite");
  }
  窗.线("单");
  窗.框("Esc/i 关闭　v 看备注　n 写备注", "brightYellow");
  窗.完成();
  return 窗.行们;
}

function 画写弹窗(app, app宽) {
  const 弹 = app.弹窗;
  const 窗 = 造弹窗(app宽, 弹.名);
  窗.行们.push(着色底(窗.双("╔", "╦", "╗"), "brightCyan", "bgDark"));
  窗.框(" 写备注 · " + 弹.名, "brightWhite");
  窗.线("双");
  窗.塞("", "white");
  窗.塞("", "white");
  // 输入行：内容按内宽-2 折行显示，末行接光标
  const 前 = 弹.缓冲;
  const 行们 = 折行("> " + 前, 窗.内宽);
  行们.forEach((段, i) => {
    const 是末 = i === 行们.length - 1;
    const 正文 = 着色(段, "brightWhite") + (是末 ? 着色("█", "reverse") : "");
    窗.行们.push(着色底("║", "brightCyan", "bgDark") + 着色底(" ", "brightWhite", "bgDark") + 着色底(段, "brightWhite", "bgDark") + (是末 ? 着色底("█", "brightWhite", "bgDark") : "") + 着色底(" ".repeat(Math.max(0, 窗.内宽 - 显示宽度(段) - (是末 ? 1 : 0))), "brightWhite", "bgDark") + 着色底(" ", "brightWhite", "bgDark") + 着色底("║", "brightCyan", "bgDark"));
  });
  窗.塞("", "white");
  窗.塞("", "white");
  窗.线("单");
  窗.框("回车保存　Esc 取消　全删空=删除　Ctrl+N 小窗(中文稳)", "brightYellow");
  窗.完成();
  return 窗.行们;
}

function 画备注弹窗(app, app宽) {
  const 弹 = app.弹窗;
  if (!弹) return [];
  if (弹.种 === "写") return 画写弹窗(app, app宽);
  if (弹.种 === "明细") return 画明细弹窗(app, app宽);
  const 窗 = 造弹窗(app宽, 弹.名);
  const 状态 = 弹.状态 || "开";
  const 状态色 = 状态 === "已关" ? "brightGreen" : 状态 === "已答" ? "brightCyan" : "brightYellow";
  窗.行们.push(着色底(窗.双("╔", "╦", "╗"), "brightCyan", "bgDark"));
  窗.框(" 备注 · " + 弹.名, "brightWhite");
  窗.线("双");
  窗.塞(`状态 ${状态}　写于 ${弹.写于 || "?"}`, 状态色);
  窗.线("单");
  窗.框("【我写的】", "brightYellow");
  窗.塞(弹.文本 || "", "brightWhite");
  const 对话 = Array.isArray(弹.对话) ? 弹.对话 : [];
  if (对话.length) {
    窗.塞("", "white");
    窗.框("【往来】", "brightCyan");
    for (const 句 of 对话) 窗.塞(`${句.谁} ${句.时 || ""}：${句.文本 || ""}`, 句.谁 === "木婉清" ? "brightGreen" : "brightYellow");
  }
  窗.塞("", "white");
  窗.线("单");
  窗.框("Esc/v 关闭　n 改写　c 关掉这条", "brightYellow");
  窗.完成();
  return 窗.行们;
}

// 「跑完」列的判据只有一个：程序今天到底跑了没有（issue #869）。
// 跑出什么结果（待处理 N 条 / 14/14 店 / 要你处理）放到「今天的结果」列，两件事不再混在一个勾里。
function 待办格(项, 进度, 文) {
  // 首页只给一个符号（老板 2026-12-02 18:0x：明细一屏显示不完，首页只留符号，按 i 弹窗看详情）
  //   N   = 待处理/待办 N 条（黄色，数字本身就是「他还欠多少」）
  //   ✘  = 有失败/拦截/异常（红）
  //   ⏳  = 正在跑
  //   ─  = 还没跑（红）
  //   ✔  = 跑完且没问题（绿）
  const 实况 = String(文 || 项.备注短 || "");
  if (项.进行中) return { 文: "⏳", 对齐: "center", 色: "brightCyan" };
  // issue #882（黎路遥 2026-12-03 16:0x）：「标记我处理完了，结果数字还是1」——再报一次。
  //   上一版把条件写成「手工且程序未完」，把「程序完」误当成「没有欠账」。
  //   实际 `程序完`（态.完）只表示**这一项今天跑过了**，跟「还欠不欠」无关；巡检跑成功时它就是 true。
  //   于是手工标记永远进不了这个分支，落到下面的「待处理 N」——他标完永远看还是 1。
  //   现在：人标了完成，就无条件优先于程序扫出来的旧账（只认手工，程序自己跑完照实显示）。
  if (项.手工) return { 文: "✔", 对齐: "center", 色: "brightYellow" };
  // issue #901：进度里有结构化的待办数（发票复用验收页同一套判据）就先用它，
  //   不再靠从「说明」里正则抠数字。没有结构化数的项仍走下面的文字解析。
  if (进度 && Number.isFinite(进度.待办数) && 进度.待办数 > 0) {
    return { 文: String(进度.待办数), 对齐: "center", 色: "brightYellow" };
  }
  const 条 = 实况.match(/(?:待处理|待办)\s*(\d+)/);
  if (条 && Number(条[1]) > 0) return { 文: String(Number(条[1])), 对齐: "center", 色: "brightYellow" };
  if (/拦住|失败|没认出来|异常|不一致/.test(实况)) return { 文: "✘", 对齐: "center", 色: "brightRed" };
  if (项.完) return { 文: "✔", 对齐: "center", 色: "brightGreen" };
  return { 文: "─", 对齐: "center", 色: "brightRed" };
}

function 状态格(项) {
  // 手工完成（老板自己标的）优先显示，跟程序跑完要能分出来：程序跑完是绿色 ✔，人工标的是黄色 ✔·
  // 黎路遥 2026-12-02 issue #865：「补差表 待处理 2 条，我已经完成了，要我能手动标记」
  // issue #882：原来把「跑过了」当「没欠账」，标记永远显示不出来；改成人优先。
  if (项.手工) return { 文: "✔·", 对齐: "center", 色: "brightYellow" };
  if (项.完) return { 文: "✔", 对齐: "center", 色: "brightGreen" };
  if (项.进行中) return { 文: "⏳", 对齐: "center", 色: "brightCyan" };
  return { 文: "☐", 对齐: "center", 色: "brightYellow" };
}

// 项详情页：没有独立 TUI 的项（ERP/补差/改单/交接表…）就在这里看订单级明细，
// 数据直接读该项今天的 runtime json（唯一真源）。
// 明细页统一走 明细TUI.js 的渲染（表格/翻页/选中行反色都在那边，一处改处处生效）
const { 造明细页 } = require("./明细TUI");
const 群通知 = require("./群通知");
// 哪些项应该在哪个群通知（老板 2026-12-02：#940 页面要能看见群通知状态）
const 群通知表 = {
  3: ["ERP", "售后群"],
  4: ["补差表", "售后群"],
  5: ["改单表", "售前群"],
  6: ["交接表", "售后群"],
};
const 明细页缓存 = new Map();
function 渲染详情(app, 详情) {
  const 键 = String(详情.编号);
  if (!明细页缓存.has(键)) {
    明细页缓存.set(
      键,
      造明细页({
        标题: 详情.标题,
        取数据: () => 详情,
        群通知: 群通知表[Number(详情.编号)]
          ? (数) => {
              const [词, 群] = 群通知表[Number(详情.编号)];
              const 得 = 群通知.查(词, 群);
              return {
                文: 群通知.文案从查(得, 群, {
                  数据时间: 数 && 数.时间,
                  行数: 数 && Array.isArray(数.行们) ? 数.行们.length : undefined,
                }),
                好: 得.已发,
              };
            }
          : undefined,
      }),
    );
  }
  const 页 = 明细页缓存.get(键);
  const 行们 = 页.render(app);
  return 行们.concat(["", "  " + 着色("Esc / ← 返回清单", "brightCyan")]);
}

function 打开项(app, 项) {
  // issue #877：ERP 在「界面清单.js」里登记了叫法，但 工具/起TUI.json 里根本没有这个窗，
  //   先走起窗 → 起TUI 报「没认出来「ERP」」红字挂底部。有项详情的先给详情，别去撞墙。
  if (有详情(项.编号)) {
    app.详情 = 取详情(项.编号);
    app.详情滚动 = 0;
    app.提示 = "";
    return;
  }
  const 界面 = 取界面(项.编号);
  if (界面) {
    app.提示 = `正在打开 ${界面.叫法}…`;
    起一个(界面.叫法, (结果) => {
      app.提示 = `${结果.码 === 0 ? "✓" : "✗"} ${界面.叫法}：${结果.话}`;
      app.requestRender();
    });
    return;
  }
  if (有详情(项.编号)) {
    app.详情 = 取详情(项.编号);
    app.详情滚动 = 0;
    app.提示 = "";
    return;
  }
  app.提示 = `「${项.名}」没有独立界面、也没有订单级 runtime：结果看巡检单备注和回执。`;
}

function 造清单页() {
  return {
    key: "1",
    title: "巡检清单",
    onEnter(app) {
      app.总览 = 读总览();
      if (app.选中 === undefined) app.选中 = 0;
      if (app.提示 === undefined) app.提示 = "";
      if (app.相位 === undefined) app.相位 = 0;
      预热(app);
      启定时刷新(app);
    },
    footer() {
      return "↑↓ 选任务　回车/序列号 进界面或明细　m 标记要我做　d 标记我处理完了　n 写备注　v 看备注　i 看明细　Esc 返回　r 重读　每 20 秒刷新　Ctrl+C 退出";
    },
    render(app) {
      if (app.详情) return 渲染详情(app, app.详情);
      const 总览 = app.总览 || 读总览();
      const 统 = 总览.统计;
      const 宽 = 算列宽(app.columns);
      const 列宽们 = [宽.序, 宽.标, 宽.名, 宽.结果];
      const 选中 = Math.min(app.选中 || 0, Math.max(0, 总览.明细.length - 1));
      const 现在 = Date.now();

      const 表头单元 = [
        { 文: "序列号", 对齐: "center" },
        { 文: "跑完", 对齐: "center" },
        { 文: "任务" },
        { 文: "待办", 对齐: "center" },
      ];

      const 表体 = [];
      let 序 = -1;
      for (const 块 of 总览.模块) {
        const 全绿 = 块.完成 === 块.总数;
        表体.push({
          类型: "标题",
          文本:
            "  " +
            着色(`${块.岗.replace(/^\d+\s*/, "")} · ${块.负责人}`, "brightWhite") +
            "　" +
            // issue #890：这里原来写「7/7 全跑完」——那是**该岗几项打了勾**，跟顶部「真核过 14」不是一把尺子，
            //   两个数并排让他以为对不上账。改成把主语说清：「7 项已跑」。
            着色(`${块.完成}/${块.总数} 项已跑${全绿 ? "完" : ""}`, 全绿 ? "brightGreen" : "brightYellow"),
        });
        表体.push({ 类型: "线", 文本: "  " + 横线(列宽们, 线.上左, 线.上中, 线.上右) });
        表体.push({ 类型: "表头", 文本: "  " + 表格行(列宽们, 表头单元, true) });
        表体.push({ 类型: "线", 文本: "  " + 横线(列宽们, 线.左中, 线.中, 线.右中) });
        for (const 项 of 块.项行) {
          序 += 1;
          const 进度 = 取进度(项.编号);
          const 分 = 进度 && Number.isFinite(进度.分子) ? 进度.分子 : 项.完 ? 1 : 0;
          const 母 = 进度 && Number.isFinite(进度.分母) && 进度.分母 > 0 ? 进度.分母 : 1;
          const 文 = (进度 && 进度.文) || (项.完 ? "完成" : 项.进行中 ? "进行中" : "未跑");
          // 行内进度条已砍（每行几乎都满格，看不出差别）；进度文字留在任务名后面，灰字，信息不丢
          const 单元们 = [
            { 文: 项按键(序), 对齐: "center", 色: "brightWhite" },
            状态格(项),
            {
              段: [
                ...(要我做.有条(项.编号) ? [{ 文: "⚑ ", 色: "brightRed" }] : []),
                { 文: 项.名, 色: 项.完 ? "brightWhite" : "brightYellow" },
                ...(项.手工 ? [{ 文: `　人工标完成 ${项.手工.标于 || ""}`, 色: "brightYellow" }] : []),
                ...(项.老板备注 ? [{ 文: `　✎ ${项.老板备注.文本}`, 色: "brightCyan" }] : []),
              ],
            },
            待办格(项, 进度, 文),
          ];
          表体.push({ 类型: "数据", 序, 单元们 });
        }
        表体.push({ 类型: "线", 文本: "  " + 横线(列宽们, 线.下左, 线.下中, 线.下右) });
        表体.push({ 类型: "空" });
      }

      const 行 = [];
      行.push("");
      // ── 顶部总进度：指挥部第一眼要看到今天整体跑成什么样
      const 总比 = 统.总 > 0 ? 统.完成 / 统.总 : 0;
      // 顶部总条（老板 2026-12-03 答「要」合并两套数字）：
      //   原来这里写「跑完 6/9 67%」——那是**首页 9 项里人打了几个勾**；
      //   而 `巡检单.cjs --查` 报「✔8／○6／☐0」是**全部 14 项机器核到没**。
      //   两批项、两把尺子，老板两边看必然觉得打架。现在主数字一律用机器核验，
      //   打勾数降到括号里当参考——「口供不算证据」是他自己定的规矩。
      const 核 = 统.核验;
      // issue #890（黎路遥 2026-12-03 16:09 截图：「这个页面要优化一下，有点乱也看不清」）：
      //   原来这一行同时塞了三套不同分母的数字，他根本对不上账：
      //     真核过 14（主项 14）｜打勾 9/9（首页 9 项）｜块标题 7/7（该岗 7 项）
      //   再加一根没标注的绿条占了大半屏宽，满格时除了「一片绿」什么都读不出来。
      //   现在只留一套尺子（机器核验），带分母；打勾数只在与核验数不一致时补一句（说清为什么差）。
      //   条只在“有欠账”时画：一张全绿的条没信息量，不如删掉（他自己就斥过「一股脑」）。
      const 主项 = 核 && 核.主项数 ? 核.主项数 : 0;
      const 全部核过 = 核 && 核.口供 === 0 && 核.未跑 === 0 && 核.真核过 > 0;
      // 黎路遥 2026-12-03 17:0x：「○ 口供 0　☐ 未跑 0 又是什么」——这两个词是我起的，他看不懂。
      //   而且 14/0/0 这种「全对」的状态摆三个数字加两个生词，就是没话找话。
      //   改成：全核过就一句话（14 项全部机器核过），有欠账才展开且用大白话。
      //   「口供」这个词从界面彻底拿掉，只留在代码和 `巡检单.cjs --查` 内部输出里。
      const 三态段 = 核
        ? 全部核过
          ? [
              着色(`${核.真核过}`, "brightGreen"),
              着色(" 项全部机器核过", "brightGreen"),
            ].join("")
          : [
              着色("机器核过 ", "brightWhite"),
              着色(`${核.真核过}`, 核.真核过 ? "brightGreen" : "brightWhite"),
              着色(" 项", "brightWhite"),
              // 「只有人打勾没证据」= 原来的「口供」。说人话。
              核.口供 > 0
                ? 着色("　", "brightWhite") +
                  着色(`${核.口供}`, "brightYellow") +
                  着色(" 项只有人打勾没证据", "brightYellow")
                : "",
              核.未跑 > 0 ? 着色("　", "brightWhite") + 着色(`${核.未跑}`, "brightRed") + 着色(" 项没跑", "brightRed") : "",
            ].join("")
        : 着色("机器还没核（跑 工具/巡检单.cjs --查）", "brightYellow");
      // 打勾数（人报的）只在跟机器核验对不上时出现，并说明为什么对不上：
      //   首页只看得到部分项、自査类不上首页，所以「打勾 9/9」永远不会等于「真核过 14/14」。
      const 有差 = 核 && 统.总 > 0 && 统.完成 === 统.总 && !全部核过;
      行.push(
        "  " +
          着色(总览.日期, "brightWhite") +
          "　" +
          三态段 +
          // 未核完才画条：条的长短就是还差多少，有信息量
          (核 && !全部核过 && 主项 > 0
            ? "　" +
              画条(核.真核过, 主项, Math.max(8, Math.min(24, app.columns - 72)), false, "brightGreen")
                .map((s) => 着色(s.文, s.色))
                .join("")
            : "") +
          (统.进行中 ? 着色("　进行中 ", "brightWhite") + 着色(`${统.进行中}`, "brightCyan") : "") +
          (核 && 核.时 ? 着色(`　${核.时} 核`, "brightCyan") : "") +
          (要我做.编号们().length ? 着色(`　要你 ${要我做.编号们().length} 件 `, "brightRed") : ""),
      );
      if (有差) {
        行.push("  " + 着色(`打勾 ${统.完成}/${统.总} ≠ 机器核到 ${核.真核过}：首页只看部分项，自查类不上首页——以机器核验为准。`, "brightYellow"));
      }
      // issue #890：「乱也看不清」的另一半原因是「全局汇总行」跟下面第一个分块标题紧贴在一起，
      //   两行长得差不多，眼睛分不出哪行是全局、哪行是第一个岗。加一道留白把它们分开。
      行.push("");

      // 滚动窗口：底部留 2 行给「选中项」和提示
      const 底部占用 = 2 + (app.提示 ? 1 : 0);
      const 可视行 = Math.max(4, app.contentHeight - 2 - 底部占用);
      let 起 = 0;
      if (表体.length > 可视行) {
        const 锚 = 表体.findIndex((x) => x.类型 === "数据" && x.序 === 选中);
        起 = Math.max(0, Math.min((锚 >= 0 ? 锚 : 0) - Math.floor(可视行 / 2), 表体.length - 可视行));
      }
      for (const 项 of 表体.slice(起, 起 + 可视行)) {
        if (项.类型 === "空") {
          行.push("");
        } else if (项.类型 === "数据") {
          const 点 = 项.序 === 选中;
          const 行文 = "  " + 表格行(列宽们, 项.单元们, 点);
          行.push(点 ? 着色(右侧补齐(行文, app.columns), "reverse") : 行文);
        } else {
          行.push(项.文本);
        }
      }

      const 当前 = 总览.明细[选中];
      if (当前) {
        const 界面 = 取界面(当前.编号);
        const 当前进度 = 取进度(当前.编号);
        行.push(
          "  " +
            着色(`序列号 ${项按键(选中)} · ${当前.名}`, "brightWhite") +
            "　" +
            (界面 ? 着色(`回车 → ${界面.名}（明细在里面）`, "brightCyan") : 着色("回车 → 没有独立界面（结果只落巡检单）", "brightYellow")) +
            (当前进度 && 当前进度.说明 ? "　" + 着色(当前进度.说明, "brightWhite") : ""),
        );
      }
      if (app.提示) {
        行.push(
          "  " + 着色(适配宽度(app.提示, Math.max(20, app.columns - 4)), /✗|拦住|失败|没认出来|没有独立/.test(app.提示) ? "brightYellow" : "brightGreen"),
        );
      }
      if (app.弹窗) return 叠加弹窗(行, 画备注弹窗(app, app.columns), app.columns);
      return 行;
    },
    handleKey(键, app) {
      // 备注弹窗打开时，只认这几个键，别的键都不动（别让 ↓ 之类穿透到背后的清单）
      if (app.弹窗) {
        // 写模式（n 进来的）：键盘全归弹窗，别漏到底层清单
        if (app.弹窗.种 === "写") {
          const 弹 = app.弹窗;
          if (键 === "escape") {
            app.弹窗 = null;
            app.提示 = "已取消（没保存）";
          } else if (键 === "enter") {
            const 保住 = 备注.设(弹.项.编号, 弹.缓冲);
            app.总览 = 读总览();
            app.弹窗 = null;
            app.提示 = 保住 ? `备注已存：${弹.项.名}` : `已清空备注：${弹.项.名}`;
          } else if (键 === "backspace") {
            弹.缓冲 = 弹.缓冲.slice(0, -1);
          } else if (键 === "ctrl-n") {
            // 中文进不来时的后路：起独立小窗（普通控制台，输入法正常）
            const 脚本 = path.join(__dirname, "备注输入窗.cjs");
            try {
              spawn("cmd.exe", ["/c", "start", "", process.execPath, 脚本, String(弹.项.编号), 弹.项.名], { detached: true, stdio: "ignore" }).unref();
              app.弹窗 = null;
              app.提示 = "已开小窗（中文稳）；写完回来看板按 r 刷新";
            } catch (e) {
              app.提示 = `开小窗失败：${e.message}`;
            }
          } else if (typeof 键 === "string" && [...键].length === 1 && 键 >= " ") {
            弹.缓冲 = (弹.缓冲 + 键).slice(0, 200);
          }
          app.requestRender();
          return true;
        }
        if (键 === "escape" || 键 === "v" || 键 === "enter" || 键 === "i") {
          // 从明细弹窗按 v 可以切去看备注，别一按就全关
          if (键 === "v" && app.弹窗.种 === "明细" && app.弹窗.项.老板备注) {
            app.弹窗 = { 种: "备注", 项: app.弹窗.项, ...app.弹窗.项.老板备注 };
          } else {
            app.弹窗 = null;
          }
          app.提示 = "";
        } else if (键 === "n") {
          const 项 = app.弹窗.项;
          app.弹窗 = null;
          const 脚本 = path.join(__dirname, "备注输入窗.cjs");
          try {
            spawn("cmd.exe", ["/c", "start", "", process.execPath, 脚本, String(项.编号), 项.名], { detached: true, stdio: "ignore" }).unref();
            app.提示 = `已开备注小窗：${项.名}（写完回来按 r 刷新）`;
          } catch (e) {
            app.提示 = `开小窗失败：${e.message}`;
          }
        } else if (键 === "c") {
          备注.改状态(app.弹窗.项.编号, "已关");
          app.总览 = 读总览();
          app.弹窗 = null;
          app.提示 = "这条备注已关掉";
        }
        app.requestRender();
        return true;
      }
      // 详情页：↑↓ 滚动，Esc/←/q 回清单（其他键一律不动弹，别在详情页里误开窗）
      if (app.详情) {
        if (键 === "escape" || 键 === "left" || 键 === "backspace" || 键 === "q") {
          app.详情 = null;
          app.详情滚动 = 0;
          app.requestRender();
          return true;
        }
        if (键 === "up" || 键 === "down") {
          const 总 = app.详情.行们.length;
          const 可视 = Math.max(4, app.contentHeight - 6);
          app.详情滚动 = Math.max(0, Math.min(Math.max(0, 总 - 可视), (app.详情滚动 || 0) + (键 === "down" ? 1 : -1)));
          app.requestRender();
          return true;
        }
        return true;
      }
      const 总览 = app.总览 || 读总览();
      const 共 = 总览.明细.length;
      if (键 === "up" || 键 === "down") {
        app.选中 = ((app.选中 || 0) + (键 === "down" ? 1 : -1) + 共) % 共;
        app.提示 = "";
        app.requestRender();
        return true;
      }
      if (键 === "enter") {
        const 项 = 总览.明细[app.选中 || 0];
        if (!项) return true;
        打开项(app, 项);
        app.requestRender();
        return true;
      }
      // 快捷键：按序列号（1~9 / 0 / a-d）直接跳那一项的明细，不用先选中再回车
      const 跳 = 总览.明细.findIndex((_, i) => 项按键(i) === 键);
      if (跳 >= 0) {
        app.选中 = 跳;
        打开项(app, 总览.明细[跳]);
        app.requestRender();
        return true;
      }
      if (键 === "m") {
        // 老板自己标「这事等我」：再按一次取消。标记只放本地当天文件，不动巡检单本身。
        const 项 = 总览.明细[app.选中 || 0];
        if (项) {
          const 现在要 = 要我做.切换(项.编号, 项.名);
          app.提示 = 现在要 ? `已标：${项.名} 要你处理（再按 m 取消）` : `已取消：${项.名}`;
        }
        app.requestRender();
        return true;
      }
      if (键 === "i") {
        // 明细弹窗：首页只留符号，具体内容在这里看（老板 2026-12-02 18:0x）
        const 项 = 总览.明细[app.选中 || 0];
        if (项) app.弹窗 = { 种: "明细", 项 };
        app.requestRender();
        return true;
      }
      if (键 === "n") {
        // 弹窗内直接写（模态）：实色背景弹窗 + 输入框，Enter 保存、Esc 取消。
        // 中文能不能进取决于终端输入法；进不来时按 Ctrl+N 起独立小窗（普通模式，中文稳）。
        const 项 = 总览.明细[app.选中 || 0];
        if (项) {
          app.弹窗 = {
            种: "写",
            项,
            缓冲: (项.老板备注 && 项.老板备注.文本) || "",
            名: 项.名,
            光标: true,
          };
          app.提示 = "";
        }
        app.requestRender();
        return true;
      }
      if (键 === "v") {
        const 项 = 总览.明细[app.选中 || 0];
        if (项) {
          if (项.老板备注) {
            app.弹窗 = { 项, ...项.老板备注 };
          } else {
            app.提示 = "这项还没有备注，按 n 写一条";
          }
        }
        app.requestRender();
        return true;
      }
      if (键 === "d") {
        // 老板人工做完的项自己标完成：再按一次取消。数据层一个字不改（表里那 2 条还在），
        // 只把「我已经处理了」这件事记在本地当天文件里，看板叠加显示。
        const 项 = 总览.明细[app.选中 || 0];
        if (项) {
          const 实况 = 项.备注短 || 项.验收 || "";
          const 现在完 = 手工完成.切换(项.编号, 项.名, 实况);
          app.总览 = 读总览();
          app.提示 = 现在完 ? `已标：${项.名} 我处理完了（数据里还是原样，再按 d 取消）` : `已取消手工完成：${项.名}`;
        }
        app.requestRender();
        return true;
      }
      if (键 === "r") {
        app.总览 = 读总览();
        清缓存();
        app.选中 = Math.min(app.选中 || 0, Math.max(0, app.总览.明细.length - 1));
        app.提示 = "";
        app.requestRender();
        return true;
      }
      return false;
    },
  };
}

// 开机预热：慢项（1号 TUI/后台进程检查要 20 秒）放后台跑，回来再重绘，绝不在渲染里等
function 预热(app) {
  const { 刷新_1号 } = require("./进度");
  刷新_1号(() => app.requestRender && app.requestRender());
}

// 定时刷新：巡检在跑时不用手动按 r（老板 2026-12-02：「总览页面能否定期刷新下」）
// 20 秒只重读巡检单（纯文件读，毫秒级，不卡界面）。
const 刷新秒 = 20;
function 启定时刷新(app) {
  if (app.刷新定时器) return;
  app.刷新定时器 = setInterval(() => {
    const 旧 = app.上次进度 || null;
    app.总览 = 读总览();
    清缓存(); // 进度列也是实时数，不清缓存就永远停在第一次读的值
    // 只把「真变了」的行标出来闪 1.5 秒（黎路遥：无变化的动画不要）；首次读不闪。
    const 新 = {};
    for (const 项 of app.总览.明细) {
      const p = 取进度(项.编号);
      新[项.编号] = p ? `${p.分子 ?? ""}/${p.分母 ?? ""}|${p.文}` : "";
    }
    if (旧) {
      const 到 = Date.now() + 1500;
      app.闪 = app.闪 || {};
      let 有变 = false;
      for (const k of Object.keys(新)) {
        if (新[k] !== 旧[k]) {
          app.闪[k] = 到;
          有变 = true;
        }
      }
      if (新.完成 !== undefined || true) {
        const 总旧 = 旧._总;
        const 总新 = `${app.总览.统计.完成}/${app.总览.统计.总}`;
        if (总旧 && 总旧 !== 总新) {
          app.闪.总 = 到;
          有变 = true;
        }
        新._总 = 总新;
      }
      if (有变) setTimeout(() => app.requestRender && app.requestRender(), 1600);
    } else {
      新._总 = `${app.总览.统计.完成}/${app.总览.统计.总}`;
    }
    app.上次进度 = 新;
    if (app.总览.明细.length) app.选中 = Math.min(app.选中 || 0, app.总览.明细.length - 1);
    app.requestRender();
  }, 刷新秒 * 1000);
  if (app.刷新定时器.unref) app.刷新定时器.unref();
}

function 主程序() {
  const app = new TUI应用({
    title: "客服工作巡检",
    pages: [造清单页()],
    statusBarProvider: () => [`${今天()}　客服总指挥部：各项状态＋进度，明细在各专项 TUI`, ``],
  });
  app.start();
  return app;
}

if (require.main === module) 主程序();

module.exports = { 造清单页, 主程序, 起一个, 算列宽, 项按键, 待办格, 状态格 };
