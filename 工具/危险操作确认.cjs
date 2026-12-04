#!/usr/bin/env node
/**
 * 危险操作确认闸门（老板 2026-10-26 18:20：不可逆操作必须输入密码）
 *
 * 用法（任何要删/批量覆盖/停用/清空/授权变更/发布上线/改写 git 历史的脚本，动手前先调它）：
 *   node 工具/危险操作确认.cjs --要做 "删掉 xxx 目录" [--密码 <他从企微念给我的4-8位>]
 *
 * 判定：
 *   密码对  → 退出码 0，打一行「已确认」，并把这次确认记进 .state/危险操作台账.jsonl
 *   没给/给错 → 退出码 2，打「拦住：需要黎路遥本人给密码」，**什么也不做**
 *
 * 密码只在 0.木婉清档案/project-config/危险操作密码.local.json（已 gitignore），
 * 不许打印明文、不许贴对话、不许写进任何 md。
 *
 * 本文件也是「判密码」的唯一真源：`判密码()` 供群发闸门（工具/企微/核实闸门.cjs）复用，
 * 免得同一套口令在两处各写一遍、漂了对不上。测试用 WANQING_PW_FILE 指到临时密码文件，
 * 仓库/用例里不出现任何明文口令。
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const 根 = path.resolve(__dirname, "..");
const 默认密码文件 = path.join(根, "0.木婉清档案", "project-config", "危险操作密码.local.json");
const 台账 = path.join(根, ".state", "危险操作台账.jsonl");

/** 本机密码文件；只有测试会设 WANQING_PW_FILE（正常跑不设该变量）。 */
function 密码文件() {
  return process.env.WANQING_PW_FILE || 默认密码文件;
}

function 读密码(文件 = 密码文件()) {
  try {
    const j = JSON.parse(fs.readFileSync(文件, "utf8"));
    return String(j.密码 || "").trim();
  } catch {
    return "";
  }
}

/**
 * 判口令，不打印、不落盘。
 * @returns {{ok:boolean, 原因?:string}} 原因只用于区分「没文件／没给／不对」，不含明文
 */
function 判密码(给的, 文件 = 密码文件()) {
  const 真密码 = 读密码(文件);
  if (!真密码) return { ok: false, 原因: "无密码文件" };
  const 输入 = String(给的 == null ? "" : 给的).trim();
  if (!输入) return { ok: false, 原因: "未给" };
  const A = Buffer.from(输入);
  const B = Buffer.from(真密码);
  if (A.length !== B.length || !crypto.timingSafeEqual(A, B)) return { ok: false, 原因: "不对" };
  return { ok: true };
}

function 主(argv) {
  let 要做 = "";
  let 给 = "";
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--要做") { 要做 = String(argv[i + 1] || ""); i += 1; }
    else if (argv[i] === "--密码") { 给 = String(argv[i + 1] || "").trim(); i += 1; }
  }

  if (!读密码()) {
    console.error("[拦住] 本机没有密码文件（或为空）：" + 密码文件() + "。先把密码定下来，再谈动手。");
    process.exit(2);
  }
  if (!给) {
    console.error("[拦住] 不可逆操作要黎路遥本人给密码。他没给，我什么都不做。要办的事：" + (要做 || "（未说明）"));
    process.exit(2);
  }
  if (!判密码(给).ok) {
    console.error("[拦住] 密码不对。别猜、别试第三遍，回去问他本人。");
    process.exit(2);
  }

  fs.mkdirSync(path.dirname(台账), { recursive: true });
  fs.appendFileSync(台账, JSON.stringify({ 时间: new Date().toISOString(), 要做, 确认人: "黎路遥" }) + "\n", "utf8");
  console.log("[已确认] 密码对，可以动手：" + (要做 || "（未说明）"));
  process.exit(0);
}

if (require.main === module) 主(process.argv.slice(2));

module.exports = { 密码文件, 读密码, 判密码 };
