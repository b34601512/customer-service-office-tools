// 进度.js · 总看板「进度」列怎么算
// 规矩：只挂口径已经跟老板对齐的项；口径没对齐的返回 null，界面显示「—」，宁可空也不猜数。
// 重点：这里**绝不允许**在渲染路径上同步跑子进程。本机查一次进程要 20 秒，同步跑＝按一下键界面僵一次
//（2026-12-01 实拍：老板说「按钮没反应」，根因就是这个）。
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");

// ── 1号（15）：TUI 在跑 1 格 + 后台督办在跑 1 格 = 2 格
// W51（2026-12-05）：判据真源在 起TUI.json 的「认进程全部」（两段都要活），这里只取结果，
// 不再自己拿「TUI 在」当「1号 在跑」。查一次走 起TUI --查 1号 --json，不再分别跑两条 PowerShell。
let 一号缓存 = null;
function 进度_1号() {
  if (!一号缓存) return { 分子: null, 分母: 2, 文: "查询中", 说明: "正在查 1号 TUI/后台督办" };
  return 一号缓存;
}

/** 把 起TUI --查 1号 --json 的段变成总看板能显示的两半（纯函数，测试不跑 PowerShell） */
function 拼一号状态(段们) {
  const 段 = Array.isArray(段们) ? 段们 : [];
  const 找 = (正) => 段.find((x) => 正.test(String((x && x.特征) || ""))) || null;
  const TUI = 找(/startControlCenter/i);
  // 配置写 src/main.js run（正斜杠），实际命令行是 src\main.js run；正则同时认两种
  const 后台 = 找(/main\.js\s+run/i);
  const 段文 = (x, 名) => {
    if (!x) return `${名}：状态没读到`;
    if (!x.在) return `${名}：没在跑${x.动作 ? `（${x.动作}）` : ""}`;
    const pid们 = Array.isArray(x.pid) ? x.pid.filter((p) => p !== null && p !== undefined) : [];
    return `${名}：在跑${pid们.length ? `（pid ${pid们.join(",")}）` : ""}`;
  };
  const 分子 = (TUI && TUI.在 ? 1 : 0) + (后台 && 后台.在 ? 1 : 0);
  const 人做 = 段.filter((x) => x && !x.在 && x.待办).map((x) => x.待办)[0] || "";
  return {
    分子,
    分母: 2,
    文: `${分子}/2`,
    说明: `${段文(TUI, "TUI")}｜${段文(后台, "后台督办")}`,
    人做,
  };
}

function 刷新_1号(回调) {
  const 收尾 = (值) => {
    一号缓存 = 值;
    if (typeof 回调 === "function") 回调(一号缓存);
  };
  execFile(
    process.execPath,
    ["D:/桌面/木婉清/工具/起TUI.cjs", "--查", "1号", "--json"],
    { encoding: "utf8", timeout: 90000 },
    (错, 出) => {
      if (错) {
        收尾({ 分子: null, 分母: 2, 文: "查询失败", 说明: `查 1号 状态失败：${错.message}` });
        return;
      }
      try {
        const j = JSON.parse(String(出 || "").trim());
        收尾(拼一号状态(j.段));
      } catch (e) {
        收尾({ 分子: null, 分母: 2, 文: "查询失败", 说明: `1号 状态读不懂：${e.message}` });
      }
    },
  );
}

// ── 9号（2）：停更口径唯一真源在 检测.js 的 九号停更原因()
function 进度_9号() {
  const 日 = 今天();
  const 停 = require("./检测").九号停更原因(日);
  if (停) return { 分子: null, 分母: null, 文: "N/A", 说明: 停 };
  const 报表 = "D:/硅基公司/员工/03.巡检员·霍青桐/专项/9.客服数据自动更新/outputs/报表";
  const 今日图 = path.join(报表, 日.replace(/-/g, ""));
  if (!fs.existsSync(今日图)) return null;
  const 图数 = fs.readdirSync(今日图).filter((f) => f.endsWith(".png")).length;
  const 期路径 = 最新文件(path.join(报表, "快照"), /^期-\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.json$/);
  const 期 = 期路径 ? path.basename(期路径).match(/^期-(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})\.json$/) : null;
  const 区间 = 期 ? `${期[1]}~${期[2]}` : "区间未读";
  return { 分子: 图数, 分母: 3, 文: `${图数}/3 图`, 说明: `区间 ${区间}` };
}

// ── 5号（1）：今天/昨天排队呼损条数（读 query_queue_loss.py 的报告）
function 进度_5号() {
  const 目 = "D:/硅基公司/员工/03.巡检员·霍青桐/专项/5.电话漏接分析/电话漏接分析后台/runtime";
  const 词 = path.join(目, `queue_loss_report_${今天().replace(/-/g, "")}.txt`);
  if (!fs.existsSync(词)) return null;
  const 文 = fs.readFileSync(词, "utf8");
  const m = 文.match(/窗口内呼损合计：(\d+) 条｜排队阶段：(\d+) 条/);
  if (!m) return null;
  return { 分子: Number(m[2]), 分母: null, 文: `排队呼损 ${m[2]} 条`, 说明: `窗口内共 ${m[1]} 条，排队阶段 ${m[2]} 条` };
}

// ── ERP（3）/ 补差（4）/ 改单（5）：读各自今天的结果 json 里的计数
function 进度_ERP() {
  const j = 今日json("D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/runtime", /^未审核-/);
  if (!j) return null;
  const 多 = Array.isArray(j.待处理) ? j.待处理.length : null;
  return 多 === null ? null : { 分子: null, 分母: null, 文: `待处理 ${多} 条`, 说明: `列表 ${j.列表总数 ?? "?"} 行、电商 ${j.电商行数 ?? "?"} 行` };
}

function 进度_补差() {
  const j = 今日json("D:/硅基公司/员工/03.巡检员·霍青桐/专项/补差表检查/runtime", /^补差表-/);
  if (!j || j.待处理数 === undefined) return null;
  return { 分子: null, 分母: null, 文: `待处理 ${j.待处理数} 条`, 说明: `扫 ${j.扫描行数 ?? "?"} 行，超 ${j.阈值天数 ?? "?"} 天未付款` };
}

function 进度_改单() {
  const j = 今日json("D:/硅基公司/员工/03.巡检员·霍青桐/专项/改单表检查/runtime", /^改单表-/);
  if (!j || j.待处理数 === undefined) return null;
  return { 分子: null, 分母: null, 文: `H 空 ${j.待处理数} 条`, 说明: `数据行 ${j.数据行 ?? "?"}，待同步平台单号` };
}

// ── 交接表（6）：先看今天能不能核（京东仓数据不是今天就不出名单），能核就报分类数
function 进度_交接表() {
  const 导入 = "D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/30.检查交接跟进表/runtime/state/京东仓退货数据-导入状态.json";
  const 日 = 今天();
  try {
    const j = JSON.parse(fs.readFileSync(导入, "utf8"));
    const 仓日 = String(j.csv || "").match(/(\d{8})/);
    const 是今天 = 仓日 && 仓日[1] === 日.replace(/-/g, "");
    if (!是今天) return { 分子: null, 分母: null, 文: "等今日京东仓", 说明: `金山京东仓退货数据停在 ${仓日 ? 仓日[1].slice(0, 4) + "-" + 仓日[1].slice(4, 6) + "-" + 仓日[1].slice(6) : "?"}，不是今天，按规矩不拿旧数据出名单` };
  } catch {
    return null;
  }
  const j = 今日json("D:/硅基公司/员工/03.巡检员·霍青桐/专项/金山文档交接跟进表检查/runtime", /^交接表-核对-/);
  if (!j) return null;
  const 数 = (名) => (Array.isArray(j[名]) ? j[名].length : null);
  return { 分子: null, 分母: null, 文: `未退回 ${数("真未退回") ?? "?"} 条`, 说明: `能勾 ${数("能勾") ?? "?"}、非主单 ${数("非主单") ?? "?"}、未核 ${数("未核") ?? "?"}` };
}

// 今天日期：与巡检单一致用本机时区
function 今天() {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
}

// 目录里符合正则、且改过名里带今天日期的 json（文件名里日期段 …—YYYYMMDD—…）
function 今日json(目录, 前缀) {
  const p = 最新文件(目录, new RegExp(前缀.source + ".*" + 今天().replace(/-/g, "") + ".*\\.json$"));
  if (!p) return null;
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

// ── 22号（13）：14 店内已读数 + 漏几条 + 待商家动作几单
function 进度_22号() {
  try {
    const 模 = require("D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/tui/数据快照.js");
    const 快 = 模.读快照();
    const 统 = 快.统计;
    const 有漏 = 快.明细.filter((x) => x.类型 === "有漏").length;
    const 待动作 = 统.待商家动作条 || 0;
    // 2026-12-08 老板令：31 号退款货物拦截并入 22 号；紫/红/橙是要人动手的，蓝(钱没退)不算。
    const 货 = 模.读退款货物();
    const 货待 = 货.存在 ? 货.行们.filter((x) => ["purple", "red", "orange"].includes(x.level)).length : 0;
    return {
      分子: 统.店数 - 统.未读到店,
      分母: 统.店数,
      文: `${统.店数 - 统.未读到店}/${统.店数} 店`,
      // #913（黎路遥 2026-12-05 09:59 备注）：「后台漏出里里面有实际漏处理的，为什么客服主管待办这里绿灯」。
      //   有漏 = 实际漏处理，必须人做；待商家动作是等商家，不算客服主管的活。
      //   以前这里不返回需人工数，待办格落到「项.完」→ 画绿 ●；现在按有漏条数显示黄数字，0 显示灰 0。
      需人工数: 有漏 + 货待,
      说明: `有漏 ${有漏} 条、退款货物漏拦 ${货待} 单、待商家动作 ${待动作} 单`,
    };
  } catch (错) {
    return { 分子: null, 分母: null, 文: "—", 需人工数: null, 说明: `22号快照读不到：${错.message}` };
  }
}

// ── 12（8）：发票。待办数唯一真源＝发票验收页那套判据（登记总览数据.构建登记验收视图）。
// issue #901：明细页「待办 1」、总览却因 12 号没接进度而退回 ✔。这里不许另算一套，
//   直接复用 05 号验收页的同一批函数：读取待办发票 → 待登记条目 → 核对缓存 → 构建视图。
function 进度_发票(选项 = {}) {
  try {
    // #912（黎路遥 2026-12-05）：「为什么一按 j 就亮绿灯」——发票的待办数是拿平台旧清单算的，
    //   今天 05 号还没跑只读同步时也会算出「需人工 0」，于是一按 j（重新渲染）就冒绿 ●。
    //   先认今天的同步留档：文件不在＝今天没跑，返 null 让界面画「—」，绝不拿旧数据报平安。
    const 留档目录 =
      选项.留档目录 || "D:/硅基公司/员工/05.发票专员·李沅芷/专项/2.发票自动化/runtime";
    const 日 = 选项.日期 || 今天().replace(/-/g, "");
    const 留档 = path.join(留档目录, `同步留档-${日}.jsonl`);
    if (!fs.existsSync(留档)) {
      return {
        分子: null,
        分母: null,
        文: "—",
        待办数: null,
        需人工数: null,
        说明: `今天还没跑发票只读同步（同步留档-${日}.jsonl 不存在）；05号跑完才有今天的待办口径`,
      };
    }
    const 模 = require("D:/硅基公司/员工/05.发票专员·李沅芷/专项/2.发票自动化/tui/登记总览数据");
    const 待 = 模.读取待办发票();
    const 条目 = 模.读取待登记条目();
    const 视图 = 模.构建登记验收视图({ 发票: 待.发票, 待登记条目: 条目, 核对: 模.读取核对缓存() });
    const 汇 = 视图.汇总;
    const 拆 = [
      ["缺字段", 汇.缺字段],
      ["已冲红", 汇.已冲红],
      ["待登记", 汇.待登记],
      ["未核对", 汇.未核对],
    ]
      .filter(([, 数]) => 数 > 0)
      .map(([名, 数]) => `${名} ${数}`)
      .join("、");
    const 坏 = [];
    if (Array.isArray(待.读取失败) && 待.读取失败.length) 坏.push(`${待.读取失败.map((x) => x.平台).join("/")} 订单记录读不到`);
    if (待.台账读取错误) 坏.push("回传台账读不到");
    const 核时 = 视图.核对时间 ? new Date(视图.核对时间).toLocaleTimeString("zh-CN", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit", hour12: false }) : "";
    return {
      分子: 汇.已登记,
      分母: 汇.共,
      文: `待办 ${汇.待办} 条`,
      待办数: 汇.待办,
      // issue #905：总看板右侧列是「客服主管待办」，只挂人要做的量。
      // 待办数 保留原语义（程序还没登的也算），重跑/明细里还要用它。
      需人工数: 汇.需人工,
      说明:
        `共 ${汇.共} 单：已登记 ${汇.已登记}、待办 ${汇.待办}（其中需人工 ${汇.需人工}）${拆 ? `（${拆}）` : ""}` +
        (汇.失败 ? `、失败 ${汇.失败}` : "") +
        (核时 ? `；云端核对 ${核时}` : "；云端还没核对") +
        (坏.length ? `；⚠ ${坏.join("、")}，数可能少` : ""),
    };
  } catch (错) {
    return { 分子: null, 分母: null, 文: "—", 待办数: null, 需人工数: null, 说明: `发票数据读不到：${(错 && 错.message) || 错}` };
  }
}

// 只挂口径已对齐的项；发票不硬挂
const 适配表 = { 15: 进度_1号, 1: 进度_5号, 2: 进度_9号, 3: 进度_ERP, 4: 进度_补差, 5: 进度_改单, 6: 进度_交接表, 12: 进度_发票, 13: 进度_22号 };
const 缓存表 = new Map();

function 取进度(编号) {
  const 号 = Number(编号);
  const 函数 = 适配表[号];
  if (!函数) return null;
  if (缓存表.has(号)) return 缓存表.get(号);
  if (号 === 15) return 函数(); // 只回缓存值（可能还是「查…」），绝不在这里跑子进程
  try {
    const 值 = 函数();
    缓存表.set(号, 值);
    return 值;
  } catch {
    return null;
  }
}

function 清缓存() {
  缓存表.clear();
  一号缓存 = null;
}

// #900 一键重跑只动一项：清/记单项缓存，别顺手把别的项也清掉（清了它们就退回「查询中」）。
function 清一项缓存(编号) {
  const 号 = Number(编号);
  if (号 === 15) {
    一号缓存 = null;
    return;
  }
  缓存表.delete(号);
}

/** 把重跑子进程查到的新值写回缓存，父进程不用再跑一遍 PowerShell */
function 记一项缓存(编号, 值) {
  const 号 = Number(编号);
  if (号 === 15) {
    一号缓存 = 值 || null;
    return;
  }
  if (值) 缓存表.set(号, 值);
  else 缓存表.delete(号);
}

// 目录下最新一个匹配文件（按 mtime），目录/正则不合法就当没有
function 最新文件(目录, 正则) {
  let 名们 = [];
  try {
    名们 = fs.readdirSync(目录);
  } catch {
    return null;
  }
  let 最优 = null;
  let 最优时 = 0;
  for (const 名 of 名们) {
    if (!正则.test(名)) continue;
    let 时 = 0;
    try {
      时 = fs.statSync(path.join(目录, 名)).mtimeMs;
    } catch {
      continue;
    }
    if (时 > 最优时) {
      最优时 = 时;
      最优 = path.join(目录, 名);
    }
  }
  return 最优;
}

module.exports = { 取进度, 刷新_1号, 清缓存, 清一项缓存, 记一项缓存, 进度_发票, 拼一号状态 };
