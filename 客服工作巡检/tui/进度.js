// 进度.js · 总看板「进度」列怎么算
// 规矩：只挂口径已经跟老板对齐的项；口径没对齐的返回 null，界面显示「—」，宁可空也不猜数。
// 重点：这里**绝不允许**在渲染路径上同步跑子进程。本机查一次进程要 20 秒，同步跑＝按一下键界面僵一次
//（2026-12-01 实拍：老板说「按钮没反应」，根因就是这个）。
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");

// ── 1号（15）：TUI 在跑 1 格 + 后台在跑 1 格 = 2 格
let 一号缓存 = null;
function 进度_1号() {
  if (!一号缓存) return { 分子: null, 分母: 2, 文: "查…", 说明: "正在查 1号 TUI/后台" };
  return 一号缓存;
}

function 刷新_1号(回调) {
  const 收尾 = (TUI在, 后台) => {
    const 得 = (TUI在 ? 1 : 0) + (后台 ? 1 : 0);
    一号缓存 = { 分子: 得, 分母: 2, 文: `${得}/2`, 说明: `TUI ${TUI在 ? "在" : "缺"}、后台 ${后台 ? "在" : "缺"}` };
    if (typeof 回调 === "function") 回调(一号缓存);
  };
  execFile(process.execPath, ["D:/桌面/木婉清/工具/起TUI.cjs", "--看"], { encoding: "utf8", timeout: 90000 }, (错, 出) => {
    const TUI在 = !错 && /1号\s*在跑/.test(String(出 || ""));
    // PowerShell 必须设 UTF-8，否则输出的中文是乱码，命令行里永远匹配不上
    const 查 =
      "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter 'Name=''node.exe''' | ForEach-Object { $_.CommandLine }";
    execFile("powershell.exe", ["-NoProfile", "-Command", 查], { encoding: "utf8", timeout: 90000 }, (错2, 全) => {
      const 后台 = !错2 && /main\.js\s+run/.test(String(全 || ""));
      收尾(TUI在, 后台);
    });
  });
}

// ── 9号（2）：老板定 12-01/12-02 月初不出报表，12-03 恢复
function 进度_9号() {
  const 日 = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
  if (/-(01|02)$/.test(日)) return { 分子: null, 分母: null, 文: "N/A", 说明: "月初不出（12-03 恢复）" };
  return null;
}

// ── 22号（13）：14 店内已读数 + 漏几条 + 待商家动作几单
function 进度_22号() {
  try {
    const 模 = require("D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/tui/数据快照.js");
    const 快 = 模.读快照();
    const 统 = 快.统计;
    const 有漏 = 快.明细.filter((x) => x.类型 === "有漏").length;
    const 待动作 = 统.待商家动作条 || 0;
    return {
      分子: 统.店数 - 统.未读到店,
      分母: 统.店数,
      文: `${统.店数 - 统.未读到店}/${统.店数} 店`,
      说明: `有漏 ${有漏} 条、待商家动作 ${待动作} 单`,
    };
  } catch (错) {
    return { 分子: null, 分母: null, 文: "—", 说明: `22号快照读不到：${错.message}` };
  }
}

// 只挂口径已对齐的项；5号/交接表/发票口径没对齐前不硬挂
const 适配表 = { 15: 进度_1号, 2: 进度_9号, 13: 进度_22号 };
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

module.exports = { 取进度, 刷新_1号, 清缓存 };
