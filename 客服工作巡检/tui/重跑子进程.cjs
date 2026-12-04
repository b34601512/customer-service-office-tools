// 重跑子进程：只处理 argv 给的那一个编号。
//   ① 先跑该项登记的**只读**重跑命令（异步、180 秒硬超时、整棵进程树一起杀）；
//   ② 命令成功后再重读该项今天的 runtime 产物；
//   ③ 把结果打成一行 JSON 交回父进程（父进程是 tui/重跑.js）。
// 为什么命令也在子进程里跑：命令要联网/开浏览器，可能几分钟；放主进程会卡住 TUI。
// 本文件不要 require 任何 TUI（只要数据层），跑完就退出。
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const 检测 = require("./检测");
const 项详情 = require("./项详情");
const 进度 = require("./进度");
const 重跑 = require("./重跑");
const 重跑命令 = require("./重跑命令");

const 标记 = 重跑.标记;
// 规格：命令异步、超时 180 秒。父进程另有 210 秒总超时（多 30 秒给收尸/写日志）。
const 命令超时毫秒 = 180000;

/** 真实报错压成一行（完整输出已经写进重跑日志，界面只拿一行） */
function 首行(文本) {
  const 行们 = String(文本 || "")
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  return 行们[0] || "";
}

/** 失败时取「最像原因」的一行：stderr 首行；没有 stderr 才取 stdout 最后一行 */
function 错因(得) {
  const 错行 = String(得.错 || "")
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (错行.length) return 错行[0];
  const 出行 = String(得.出 || "")
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  return 出行[出行.length - 1] || 得.说明 || `命令退出码 ${得.码}`;
}

/** 把命令的完整 stdout/stderr 落进当天重跑日志；界面不显示几千行输出 */
function 记命令日志(命令, 得) {
  try {
    const 文件 = 重跑.日志路径();
    fs.mkdirSync(path.dirname(文件), { recursive: true });
    const 时 = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Shanghai" });
    const 头 = `[${时}] ── 命令 #${命令.编号} ${path.basename(命令.脚本)} ${命令.参数.join(" ")} ──\n`;
    const 身 = `退出码 ${得.码}　用时 ${得.用时秒} 秒\n--- stdout ---\n${得.出 || ""}\n--- stderr ---\n${得.错 || ""}\n`;
    fs.appendFileSync(文件, 头 + 身, "utf8");
  } catch {
    // 日志写不了不能反过来把重跑结果吞掉；父进程收尾还会再写一行摘要
  }
}

/**
 * 跑一个只读命令。返回 { 好, 码, 出, 错, 说明, 用时秒 }，永不抛出。
 * 超时：taskkill /T 杀整棵进程树（脚本可能自己拉浏览器/子进程），再留 5 秒收尸。
 */
function 跑命令(命令, 超时毫秒 = 命令超时毫秒) {
  return new Promise((解决) => {
    const 开始 = Date.now();
    let 出 = "";
    let 错 = "";
    let 已收 = false;
    let 已超时 = false;
    let 兜底 = null;
    let 子 = null;
    const 收 = (码, 说明 = "") => {
      if (已收) return;
      已收 = true;
      if (兜底) clearTimeout(兜底);
      解决({
        好: 码 === 0 && !说明,
        码,
        出,
        错,
        说明,
        用时秒: Math.max(0, Math.round((Date.now() - 开始) / 1000)),
      });
    };
    try {
      子 = spawn(process.execPath, 命令行(命令), {
        cwd: path.dirname(命令.脚本),
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (错起) {
      收(-1, `起命令失败：${错起.message}`);
      return;
    }

    const 超时说明 = `超时（${Math.round(超时毫秒 / 1000)} 秒还没跑完，已杀进程树）`;
    const 定时 = setTimeout(() => {
      已超时 = true;
      // 先杀树，再兜底 kill 父进程；5 秒还不 close 就照实报超时，不许一直挂着。
      try {
        spawn("taskkill.exe", ["/PID", String(子.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
      } catch {}
      try {
        子.kill();
      } catch {}
      兜底 = setTimeout(() => 收(-1, 超时说明), 5000);
    }, 超时毫秒);
    子.stdout.on("data", (块) => {
      出 += 块;
    });
    子.stderr.on("data", (块) => {
      错 += 块;
    });
    子.on("error", (错起) => {
      clearTimeout(定时);
      收(-1, `命令起不来：${错起.message}`);
    });
    子.on("close", (码) => {
      clearTimeout(定时);
      // 超时后子进程也可能恰好以 0 退出；那不算成功，必须照实报超时。
      收(已超时 ? -1 : 码, 已超时 ? 超时说明 : "");
    });
  });
}

// 1号（15）的进度要现场查一次起TUI/后台进程，但那是 20~90 秒的事：给个上限，
// 超时就照实说查不到，绝不把「查询中」当成结果。
function 等一号进度(上限毫秒 = 30000) {
  return new Promise((解决) => {
    let 定 = false;
    const 收 = () => {
      if (定) return;
      定 = true;
      解决(进度.取进度(15));
    };
    进度.刷新_1号(收);
    setTimeout(收, 上限毫秒);
  });
}

/** 命令成功后重读这一项今天的产物（只动这一项的缓存） */
async function 收产物(编号) {
  const 检测结果 = 检测.查一项(编号);
  const 详情 = 项详情.有编号(编号) ? 项详情.取详情(编号) : null;

  进度.清一项缓存(编号);
  let 进度值 = 进度.取进度(编号);
  if (编号 === 15) 进度值 = await 等一号进度();

  const 明细空原因 =
    详情 && 详情.只有离线
      ? "只有离线测试数据，不能当结果"
      : 详情 && !详情.文件
        ? "今天还没有结果文件"
        : 详情 && 详情.行们.length === 0
          ? "结果文件在、真 0 条"
          : "";

  return {
    待处理数: 重跑.待处理数(详情, 进度值),
    进度文: (进度值 && 进度值.文) || "",
    检测: { 状态: 检测结果.状态, 文: 检测结果.文, 说明: 检测结果.说明 },
    详情: 详情
      ? {
          文件: 详情.文件 || "",
          时间: 详情.时间 ? 详情.时间.toLocaleString("sv-SE") : "",
          行数: 详情.行们.length,
          列头: (详情.列头 || []).map((h) => h.文),
          说明: 详情.说明 || "",
          明细空原因,
          只有离线: Boolean(详情.只有离线),
        }
      : null,
    进度: 进度值 || null,
  };
}

/**
 * 跑一项；可注入 执行命令（单测用，避免真的去后台）与 不记日志。
 * 返回结果对象；调用方负责打成一行 JSON。
 */
async function 跑一项(编号, 选项 = {}) {
  const 号 = Number(编号);
  const 规 = 检测.判据[号];
  if (!规) {
    return { 编号: 号, 状态: "失败", 项名: `第 ${号} 项`, 待处理数: null, 时: 重跑.时现在(), 错: "检测表里没有这一项（检测.js 判据），没法重查" };
  }

  const 命令 = 重跑命令.取命令(号);
  if (!命令) {
    return {
      编号: 号,
      状态: "失败",
      项名: 规.名,
      待处理数: null,
      时: 重跑.时现在(),
      错: "这一项没登记只读重跑命令；请在对应 TUI/专项里重跑，看板不代跑",
    };
  }

  const 脚本问题 = 重跑命令.脚本问题(号);
  if (脚本问题) {
    return { 编号: 号, 状态: "失败", 项名: 规.名, 待处理数: null, 时: 重跑.时现在(), 错: 脚本问题 };
  }

  const 执行 = typeof 选项.执行命令 === "function" ? 选项.执行命令 : 跑命令;
  const 命令结果 = await 执行(命令);
  if (!选项.不记日志) 记命令日志(命令, 命令结果);

  const 命令概要 = {
    脚本: 命令.脚本,
    参数: 命令.参数,
    说明: 命令.说明,
    退出码: 命令结果.码,
    用时秒: 命令结果.用时秒,
  };

  if (!命令结果.好) {
    return {
      编号: 号,
      状态: "失败",
      项名: 规.名,
      待处理数: null,
      时: 重跑.时现在(),
      错: `${path.basename(命令.脚本)}：${错因(命令结果)}`,
      命令: 命令概要,
    };
  }

  const 产物 = await 收产物(号);
  return { 编号: 号, 状态: "ok", 项名: 规.名, 时: 重跑.时现在(), 错: "", 命令: 命令概要, ...产物 };
}

function 命令行(命令) {
  return [命令.脚本, ...命令.参数];
}

if (require.main === module) {
  const 编号 = Number(process.argv[2]);
  跑一项(编号)
    .then((得) => {
      process.stdout.write(标记 + JSON.stringify(得) + "\n");
    })
    .catch((错) => {
      process.stdout.write(
        标记 +
          JSON.stringify({
            编号,
            状态: "失败",
            项名: (检测.判据[编号] && 检测.判据[编号].名) || `第 ${编号} 项`,
            待处理数: null,
            时: 重跑.时现在(),
            错: (错 && 错.stack) || String(错),
          }) +
          "\n",
      );
    });
}

module.exports = { 跑一项, 跑命令, 收产物, 命令超时毫秒 };
