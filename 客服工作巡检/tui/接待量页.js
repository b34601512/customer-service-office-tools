// 售后接待量·四路页面（issue #896 界面 · W25 2026-12-04）
//
// 一句话：把 `数据源/接待量多维度.cjs` 吐出来的四路数（直接接待 / 电话接听 / 电话外呼 / 小蟹私域接待）
//   排成一页；**页面不重算、不补 0、不改口径**——值、时间范围、口径、缺口全部原样来自读取器。
//
// 为什么放总看板，而不是 9号 TUI / 对比图：
//   「售后接待量」现在只出现在 9号 TUI（src/cli/tui/pages/reports.js:394 店铺接待量排名）
//   和客服对比图 PNG（scripts/报表引擎/口径.cjs:213 售后接待量卡）。9号/5号/1号 的脚本与数据
//   归 03 号，本单一律不改；总看板（木婉清自己的只读界面）本来没有接待量页，所以加在这里。
//
// 老板 #896 的两条硬要求（照原文落，不在界面层发挥）：
//   1. 每个数必须带口径标签，且**时间范围写在同一个值行上**（他的原话：取值时间范围要一致）；
//   2. `值=null` 显示 `—` 加一句原因（从 缺口 里取对应那条），**不许显示 0**。
//
// #896 W37（老板 2026-12-04 18:2x 「按老规矩」）：直接接待不出当天数，报 9号 最新一期快照的
//   「月初累加到该期结束日」数；区间字样必须写在值行上，落后几天写在下一行——页面不掏任何数、不重算，
//   全部取自读取器（快照是唯一真源，这里不另算一套）。
//
// 数据是活的（1号督办台还在写当天文件），所以只缓存「上一次读到的结果」，页面按 r 重读；
//   页头带读取器生成时间，看的人能知道这个快照是哪一刻的。
const path = require("node:path");
const { spawn } = require("node:child_process");

const 共享 = "D:/硅基公司/共享/工具/tui";
const { 着色 } = require(path.join(共享, "ansi.js"));
const { 显示宽度, 右侧补齐, 左侧补齐 } = require(path.join(共享, "width.js"));
const { 状态色 } = require("./颜色");
const { 折行 } = require("./文本");

const 读取器 = path.join(__dirname, "..", "数据源", "接待量多维度.cjs");
const 读取器短路径 = "客服工作巡检/数据源/接待量多维度.cjs";
const 维度顺序 = ["直接接待", "电话接听", "电话外呼", "小蟹私域接待"];
// 木婉清 2026-12-04 已定的总口径（#896）。原文照放，不在这里改写；
// 要是老板另有指示，改这一处即可，别在下面各处再散一份。
// W37（2026-12-04 18:2x 老板「按老规矩」）：上一版写的是「今天这栏是快照…」，会被读成「有当天数」；
//   现在直接说明接待是「月初累加到该期结束日」，不出当天单日数。
const 总说明 = "直接接待＝9号 快照「月初累加到该期结束日」，不是单日数；按人看本月，另三路是单日窗口";
const 缺省原因 = "读取器没给原因（缺口里没有这一条），不能当成 0";

function 今天() {
  const d = new Date();
  const 补 = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${补(d.getMonth() + 1)}-${补(d.getDate())}`;
}

function 千分(值) {
  const n = Number(值);
  if (!Number.isFinite(n)) return String(值);
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** 总数/按人数的显示：有数就千分位，没数就是 —（绝不把 undefined 印在页面上） */
function 数文(值) {
  const n = Number(值);
  return Number.isFinite(n) ? 千分(n) : "—";
}

function 取维度(数据, 名) {
  const 们 = 数据 && Array.isArray(数据.维度) ? 数据.维度 : [];
  return 们.find((d) => d && d.名 === 名) || null;
}

/** 缺口里对应这一维的那一条（形如「电话接听：…」），去掉前缀只留原因 */
function 取缺口原因(数据, 名) {
  const 缺口 = 数据 && Array.isArray(数据.缺口) ? 数据.缺口 : [];
  const 条 = 缺口.find((x) => String(x).startsWith(`${名}：`));
  return 条 ? String(条).slice(名.length + 1).trim() : 缺省原因;
}

function 结论说明(数据) {
  const 时 = 数据 && 数据.时间范围;
  if (!时 || !时.结论) return null;
  const 最后 = Array.isArray(时.说明) && 时.说明.length ? String(时.说明[时.说明.length - 1]) : "";
  return { 结论: String(时.结论), 说明: 最后.replace(/^结论：/, "") };
}

/** 在宽内折行并缩进；返回可直接塞进页面的彩色行 */
function 段行们(文本, 宽, 缩进, 色) {
  const 内宽 = Math.max(20, 宽 - 缩进 - 2);
  return 折行(文本, 内宽).map((x) => " ".repeat(缩进) + 着色(x, 色));
}

/** 本月按人小表：只用 备选.按人 的原顺序与原值，不重排、不重算 */
function 按人表行们(按人, 宽) {
  const 人 = Array.isArray(按人) ? 按人 : [];
  if (!人.length) return ["      本月按人：读取器没给按人明细（不显示空表，也不补 0）"];
  const 名宽 = Math.max(6, ...人.map((p) => 显示宽度(String(p.姓名 || ""))));
  const 值宽 = Math.max(6, ...人.map((p) => 显示宽度(数文(p.值))));
  const 边框 = (左, 中, 右) => 左 + "─".repeat(名宽 + 2) + 中 + "─".repeat(值宽 + 2) + 右;
  const 行 = (姓名, 值, 头) =>
    "      " +
    着色("│ ", "gray") +
    着色(右侧补齐(姓名, 名宽), 头 ? "brightCyan" : 状态色.正文) +
    着色(" │ ", "gray") +
    着色(左侧补齐(值, 值宽), 头 ? "brightCyan" : 状态色.正文) +
    着色(" │", "gray");
  const 出 = ["      本月按人（售后，按 备选.按人 原顺序）："];
  出.push("      " + 着色(边框("┌", "┬", "┐"), "gray"));
  出.push(行("姓名", "接待量", true));
  出.push("      " + 着色(边框("├", "┼", "┤"), "gray"));
  for (const p of 人) 出.push(行(String(p.姓名 || ""), 数文(p.值), false));
  出.push("      " + 着色(边框("└", "┴", "┘"), "gray"));
  return 出;
}

/** 一维的显示行：值行（含时间范围，老板要求同一行）＋ 原因/备选/口径 */
function 一维行们(数据, 名, 宽) {
  const d = 取维度(数据, 名);
  const 行们 = [];
  if (!d) {
    return [
      "  " + 着色(右侧补齐(名, 14), "brightCyan") + "  " + 着色("—", 状态色.待办) + "  " + 着色("读取器没有返回这一维", 状态色.待办),
    ];
  }
  const 缺 = d.值 === null || d.值 === undefined;
  // 值列统一右对齐（— 也不例外），四行数字／破折号才在同一列上，一眼能横看
  // 千分位：直接接待现在报的是月初累加数（2,683），跟下面「本月（整月明细）10,294」同一个写法，别一个带逗号一个不带
  const 值段 = 缺 ? 着色(左侧补齐("—", 6), 状态色.待办) : 着色(左侧补齐(数文(d.值), 6), 状态色.正文);
  // 老板 #896：「时间范围要写在同一行」——值、时间范围同一行，时间范围原样抄读取器。
  // 小蟹那一路的时间范围较长（带 UTC 截日/班次/未完），一行放不下时按宽度折、续行缩进到
  //   时间范围开始的位置（仍是同一块，不截断——末尾那个「截至几点」正是老板要看的）。
  // 取不到数时读取器可能没给时间范围：那就只留 — 和下一行的原因，不编一个假的时间范围。
  const 前缀宽 = 2 + 14 + 6 + 2;
  const 前缀 = "  " + 着色(右侧补齐(名, 14), "brightCyan") + 值段 + "  ";
  const 时 = String(d.时间范围 || "").trim();
  if (时) {
    const 时行们 = 折行(时, Math.max(16, 宽 - 前缀宽));
    行们.push(前缀 + 着色(时行们[0], "white"));
    for (const 续 of 时行们.slice(1)) 行们.push(" ".repeat(前缀宽) + 着色(续, "white"));
  } else {
    行们.push(前缀.replace(/\s+$/, ""));
  }

  // 读取器给的「说明」（直接接待：最新一期落后几天、这一期是不是平台滞动窗口）——原样照排，页面不自己编
  if (Array.isArray(d.说明)) {
    for (const 句 of d.说明) if (String(句).trim()) 行们.push(...段行们(String(句), 宽, 6, 状态色.待办));
  }

  if (缺) {
    行们.push(...段行们(`原因：${取缺口原因(数据, 名)}`, 宽, 6, 状态色.待办));
  }

  // 有备选（直接接待）：单独一行小字，明说这是本月整月，不是今天
  if (d.备选) {
    行们.push(
      "      " +
        着色(`本月（整月明细）：${数文(d.备选.值)}｜按人看本月，因为平台明细是整月的`, "brightWhite"),
    );
    行们.push(...段行们(`时间范围 ${d.备选.时间范围}　来源 ${d.备选.来源}`, 宽, 6, "white"));
    if (d.备选.说明) 行们.push(...段行们(`说明：${d.备选.说明}`, 宽, 6, "white"));
    行们.push(...按人表行们(d.备选.按人, 宽));
  }

  if (d.口径) 行们.push(...段行们(`口径：${d.口径}`, 宽, 6, "white"));
  return 行们;
}

/** 把读取结果排成整页（纯排版；数据缺什么就照实写，不猜） */
function 造行们(状态, 宽) {
  const 内宽 = Math.max(40, 宽);
  const 行们 = [];
  const 数据 = 状态 && 状态.数据;
  if (!数据) {
    const 标题 = "售后接待量 · 四路维度（#896）";
    行们.push("  " + 着色(标题, "brightCyan"));
    行们.push("  " + 着色(总说明, "brightYellow"));
    行们.push("");
    if (状态 && 状态.错) {
      行们.push(...段行们(`✕ 读取器没跑成功：${状态.错}`, 内宽, 2, 状态色.失败));
      行们.push(...段行们("没拿到数就不显示 0；按 r 重读，或查读取器本身。", 内宽, 2, 状态色.待办));
    } else {
      行们.push(...段行们(`正在读四路数（约 1 秒）：${读取器短路径} --日期 ${今天()}`, 内宽, 2, "white"));
    }
    return 行们;
  }

  行们.push(
    "  " +
      着色("售后接待量 · 四路维度（#896）", "brightCyan") +
      "  " +
      着色(`${数据.日期 || "?"}　读取器生成时间 ${数据.生成时间 || "未记"}`, "white"),
  );
  行们.push("  " + 着色(总说明, "brightYellow"));
  行们.push("");

  for (const 名 of 维度顺序) {
    行们.push(...一维行们(数据, 名, 内宽));
    行们.push("");
  }

  const 判 = 结论说明(数据);
  if (判) {
    行们.push("  " + 着色("四路是否可比：", "brightCyan") + 着色(判.结论, 判.结论 === "一致" ? 状态色.完成 : 状态色.待办));
    if (判.说明) 行们.push(...段行们(判.说明, 内宽, 6, "white"));
  } else {
    行们.push("  " + 着色("四路是否可比：读取器没给结论", 状态色.待办));
  }
  return 行们;
}

/** 页面渲染：只显示缓存的读取结果；↑↓/PgUp/PgDn 只在真的超屏时才滚 */
function 渲染(app, 宽) {
  const 行们 = 造行们(app.接待量, 宽);
  const 可视 = Math.max(5, Number(app.contentHeight) || 30);
  const 最上 = Math.max(0, 行们.length - 可视);
  const 滚 = Math.max(0, Math.min(最上, Number(app.接待量滚动) || 0));
  app.接待量滚动 = 滚;
  app.接待量最上 = 最上;
  const 段 = 行们.slice(滚, 滚 + 可视);
  // 滚动位置只在真滚了的时候提示，不占常驻行
  if (滚 > 0) 段[0] = "  " + 着色(`↑ 以上还有 ${滚} 行（PgUp 翻回）`, "gray");
  return 段;
}

/** 后台跑读取器（不卡界面）；结果只放 app.接待量，不落任何文件 */
function 载入(app) {
  const st = app.接待量 && typeof app.接待量 === "object" ? app.接待量 : (app.接待量 = {});
  if (st.载入中) return;
  st.载入中 = true;
  st.错 = "";
  const 日 = 今天();
  let 出 = "";
  let 错误 = "";
  let 子;
  try {
    子 = spawn(process.execPath, [读取器, "--日期", 日, "--漂亮=false"], {
      windowsHide: true,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (e) {
    st.载入中 = false;
    st.错 = `起不了读取器进程：${e.message}`;
    if (app.requestRender) app.requestRender();
    return;
  }
  const 钟 = setTimeout(() => {
    try {
      子.kill();
    } catch (_e) {
      /* 已经退出了 */
    }
  }, 60000);
  if (钟.unref) 钟.unref();
  子.stdout.on("data", (x) => (出 += x));
  子.stderr.on("data", (x) => (错误 += x));
  子.on("close", (码) => {
    clearTimeout(钟);
    st.载入中 = false;
    if (码 !== 0) {
      st.错 = `退出码 ${码}${错误.trim() ? `：${错误.trim().slice(0, 300)}` : "，没有输出"}`;
    } else {
      try {
        st.数据 = JSON.parse(出);
        st.错 = "";
      } catch (e) {
        st.错 = `输出不是 JSON（${e.message}）`;
      }
    }
    if (app.requestRender) app.requestRender();
  });
  if (app.requestRender) app.requestRender();
}

/** t 打开：没有数据、或缓存不是今天的，就先读一次 */
function 打开(app) {
  app.接待量视 = true;
  app.接待量滚动 = 0;
  const 有今天 = app.接待量 && app.接待量.数据 && app.接待量.数据.日期 === 今天();
  if (!有今天) 载入(app);
}

function 关闭(app) {
  app.接待量视 = false;
  app.接待量滚动 = 0;
}

/**
 * 接待量页按键。返回 true＝已消费。
 * Esc/←/F9 返回清单；F5 重读；↑↓/PgUp/PgDn 滚动（只有超屏才真动）。
 */
function 处理键(键, app) {
  if (键 === "escape" || 键 === "left" || 键 === "q" || 键 === "f9" || 键 === "t" || 键 === "backspace") {
    关闭(app);
    return true;
  }
  if (键 === "f5" || 键 === "r") {
    载入(app);
    return true;
  }
  const 步长 = Math.max(3, (Number(app.contentHeight) || 30) - 3);
  const 步 = 键 === "down" ? 1 : 键 === "up" ? -1 : 键 === "pagedown" ? 步长 : 键 === "pageup" ? -步长 : 0;
  if (步) {
    const 最上 = Number(app.接待量最上) || 0;
    app.接待量滚动 = Math.max(0, Math.min(最上, (Number(app.接待量滚动) || 0) + 步));
    return true;
  }
  return false;
}

function 页脚(app) {
  const 载 = (app && app.接待量) || {};
  return (
    "↑↓/PgUp/PgDn 翻看　F5 重读四路数　Esc/F9 返回清单" +
    (载.载入中 ? "　（正在读…）" : "") +
    (载.错 ? "　（读取器报错）" : "")
  );
}

module.exports = { 渲染, 造行们, 载入, 打开, 关闭, 处理键, 页脚, 总说明, 今天, 千分, 数文, 取缺口原因, 维度顺序 };
