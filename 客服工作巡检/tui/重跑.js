// 「重跑某一项」——老板在总览页选中某项按 R，只重查/重读这一项，不连带别的项（issue #900）。
//
// 老板原话：「我想要重跑的话要能一键重跑某项，但又不要全部所有任务都重跑」。
// 口径（写清楚，免得以后被当成万能重跑）：
//   · 重跑 = 对**这一项**重新做一次「产物新鲜度检测（检测.js 查一项）＋ 重读它今天的 runtime 明细/进度」，
//     并把这一项的缓存换掉，界面立刻显示最新待处理数；数据文件本身的时间也写进日志。
//   · 不联网、不启动抓取脚本、不写金山、不发消息——那些脚本要开浏览器/登录态，超出只读看板边界；
//     要真抓新数据，仍由各项自己的跑批负责，这里只负责「它落了新文件，我马上看见」。
//   · 只跑一项：子进程只收到一个编号，别的项一个字都不碰。
//
// 为什么放子进程：检测要查 Windows 进程（PowerShell 可能要几秒到几十秒），
//   在 TUI 主进程里同步跑会把界面卡住（2026-12-01 老板实拍「按钮没反应」就是同类问题）。
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const 项目根 = path.resolve(__dirname, "..");
const 日志目录 = path.join(项目根, "runtime");
const 子进程 = path.join(__dirname, "重跑子进程.cjs");
const 标记 = "##重跑##";
// 子进程里先跑只读命令（命令自身超时 180 秒）再重读产物；父进程多留 30 秒收尸/落日志。
const 子进程超时毫秒 = 210000;

function 今天() {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
}

function 时现在() {
  return new Date().toLocaleTimeString("zh-CN", {
    timeZone: "Asia/Shanghai",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function 日志路径(日期 = 今天()) {
  return path.join(日志目录, `重跑日志-${日期}.log`);
}

/** 完整日志进文件（失败时连 stderr 原文一起写），界面只拿一行 */
function 写日志(行, 日期 = 今天()) {
  fs.mkdirSync(日志目录, { recursive: true });
  const 时 = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Shanghai" });
  fs.appendFileSync(日志路径(日期), `[${时}] ${行}\n`, "utf8");
  return 日志路径(日期);
}

/** 真实错误压成一行（界面用）；完整内容由调用方写日志 */
function 一行(文本, 长 = 120) {
  const 净 = String(文本 ?? "").replace(/\s+/g, " ").trim();
  return 净.length > 长 ? 净.slice(0, 长 - 1) + "…" : 净;
}

/** 待处理数：明细行数为准；今天结果文件在但真 0 条就是 0；没有明细才退回进度里的数 */
function 待处理数(详情, 进度值) {
  if (详情 && Array.isArray(详情.行们) && 详情.行们.length > 0) return 详情.行们.length;
  if (详情 && 详情.文件) return 0;
  if (进度值 && Number.isFinite(进度值.待办数)) return 进度值.待办数;
  const 文 = String((进度值 && `${进度值.文 || ""} ${进度值.说明 || ""}`) || "");
  const 匹配 = 文.match(/(?:待处理|待办)\s*(\d+)/);
  return 匹配 ? Number(匹配[1]) : null;
}

/**
 * 重跑结果 → 界面一行话（TUI 和单测共用，别在渲染里各写一套格式）。
 * 成功格式：已重跑 <项名>：N 条（HH:MM:SS，数据 HH:MM）
 * 失败格式：重跑失败：<项名>：<真实报错首行>
 */
function 结果提示(项名, 结果) {
  if (!结果 || !结果.好) {
    const 原文 = String((结果 && 结果.错) || "原因未知")
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);
    return `重跑失败：${项名}：${一行(原文[0] || "原因未知", 100)}`;
  }
  const 时 = 结果.时 || 时现在();
  const 数据时刻 = 结果.详情 && 结果.详情.时间 ? String(结果.详情.时间).split(" ").pop().slice(0, 5) : "";
  const 尾巴 = 数据时刻 ? `，数据 ${数据时刻}` : "";
  const 数 = 结果.待处理数;
  if (数 === null || 数 === undefined) return `已重跑 ${项名}：—（${时}${尾巴}）`;
  return `已重跑 ${项名}：${数} 条（${时}${尾巴}）`;
}

/** 子进程只打一行 JSON；前面有别的输出（警告之类）也不影响最后一行 */
function 解析(输出) {
  const 行们 = String(输出 || "").split(/\r?\n/).filter((x) => x.includes(标记));
  if (!行们.length) return null;
  const 原文 = 行们[行们.length - 1].slice(行们[行们.length - 1].indexOf(标记) + 标记.length);
  try {
    return JSON.parse(原文);
  } catch {
    return null;
  }
}

/**
 * 重跑一项（异步，绝不阻塞界面）。
 * 回调收到：
 *   { 好, 编号, 项名, 待处理数, 进度文, 检测, 详情, 进度, 时, 错, 码, 日志 }
 */
function 重跑一项(编号, 回调) {
  const 号 = Number(编号);
  const 开始 = 时现在();
  let 输出 = "";
  let 错误 = "";
  let 已收 = false;
  let 子 = null;

  const 收尾 = (结果) => {
    if (已收) return;
    已收 = true;
    const 日志行 =
      (结果.好 ? "OK" : "FAIL") +
      ` [${号}] ${结果.项名 || ""}　待处理=${结果.待处理数 === null || 结果.待处理数 === undefined ? "—" : 结果.待处理数}` +
      `　检测=${结果.检测 ? `${结果.检测.状态}（${结果.检测.文}）` : "—"}` +
      `　数据文件=${结果.详情 && 结果.详情.文件 ? `${结果.详情.文件}（${结果.详情.行数} 行）` : "无"}` +
      `　进度=${结果.进度文 || "—"}` +
      `　命令=${结果.命令 ? `${path.basename(结果.命令.脚本)} ${(结果.命令.参数 || []).join(" ")}（退出码 ${结果.命令.退出码}，${结果.命令.用时秒} 秒）` : "未跑"}` +
      `　完成=${结果.时 || ""}` +
      `　口径=先跑只读命令再去后台重读产物（未写金山/未发消息/未改判据）` +
      (结果.错 ? `　错：${结果.错}` : "");
    let 日志 = "";
    try {
      日志 = 写日志(日志行);
    } catch (错) {
      // 日志写不了不能反过来把重跑结果吞掉；把路径和原因带给界面
      日志 = `（写日志失败：${错.message}）`;
    }
    结果.日志 = 日志;
    if (typeof 回调 === "function") 回调(结果);
  };

  try {
    子 = spawn(process.execPath, [子进程, String(号)], {
      cwd: 项目根,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (错) {
    收尾({ 好: false, 编号: 号, 项名: `第 ${号} 项`, 待处理数: null, 时: 开始, 错: `起子进程失败：${错.message}` });
    return null;
  }

  const 定时 = setTimeout(() => {
    错误 = 错误 || `超时（${Math.round(子进程超时毫秒 / 1000)} 秒还没回来）`;
    try {
      子.kill();
    } catch {}
  }, 子进程超时毫秒);

  子.stdout.on("data", (块) => {
    输出 += 块;
  });
  子.stderr.on("data", (块) => {
    错误 += 块;
  });
  子.on("error", (错) => {
    clearTimeout(定时);
    收尾({ 好: false, 编号: 号, 项名: `第 ${号} 项`, 待处理数: null, 时: 开始, 错: `子进程起不来：${错.message}` });
  });
  子.on("close", (码) => {
    clearTimeout(定时);
    const 得 = 解析(输出);
    if (!得) {
      收尾({
        好: false,
        编号: 号,
        项名: `第 ${号} 项`,
        待处理数: null,
        时: 开始,
        码,
        错: 错误.trim() || `子进程没有返回结果（退出码 ${码}）`,
      });
      return;
    }
    收尾({
      ...得,
      好: 得.状态 === "ok",
      码,
      时: 得.时 || 开始,
      错: 得.错 || (得.状态 === "ok" ? "" : 错误.trim()),
    });
  });
  return { 编号: 号, 开始 };
}

module.exports = { 重跑一项, 待处理数, 结果提示, 一行, 解析, 写日志, 日志路径, 今天, 时现在, 标记, 子进程超时毫秒 };
