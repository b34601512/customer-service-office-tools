#!/usr/bin/env node
"use strict";
/**
 * 清 runtime 旧产物 —— 默认干跑，`--执行` 才搬（先备份、逐份核对、最后才删源）。
 *
 * 为什么要有这东西（#909）：
 *   `runtime/` 是巡检每轮落产物的地方，TUI 明细页「源」那行显示的就是文件名。
 *   文件堆到几百份以后，风险不是磁盘，是**看错**——翻到十天前那份当成今天的结论
 *   （#898 / #901 就是这个形状）。所以按「天数」收口，不按份数收口：
 *   2026-10-19 一天就落了 234 份，任何「每项留 M 份」的规则都会把同一天的文件删掉，
 *   而「同一天绝不删」是硬约束。天数规则天然满足它：界外的整批走，界内一份不动。
 *
 * 三条硬规矩（代码里是硬编码，不给参数放开）：
 *   1. 界内（含今天）一份都不移；今天不因为份数多被清。
 *   2. 文件名带「离线／测试数据」的，**不看天数一律出根目录**（那些会让人以为今天真跑过）。
 *   3. 文件名没有日期的（如 `读表-改单表-原始.json`）视作常驻输入，**不动**，只报出来。
 *
 * 用法：
 *   node 工具/清runtime.cjs
 *       干跑：只读，打印将移出/保留的数量与清单前 20 行，什么都不改。
 *   node 工具/清runtime.cjs --落证据
 *       干跑 + 额外写一份证据 json（干跑默认连证据都不写，保证「不改任何文件」）。
 *   node 工具/清runtime.cjs --天数 30 --目录 "D:/桌面/木婉清/runtime"
 *   node 工具/清runtime.cjs --执行
 *       真搬：复制到 D:/备份文件夹/<日期>-木婉清runtime清理/ → 核对目标存在且大小一致 → 再删源。
 *       任何一份失败立刻停手、退出码 3，不继续搬后面的。
 *   node 工具/清runtime.cjs --备份根 <路径> --证据根 <路径>
 *       换备份/证据位置（测试与换盘用，日常不用给）。
 *
 * 退出码：0 正常；2 参数或目录不对；3 搬的过程中出错（已停手）。
 */

const fs = require("node:fs");
const path = require("node:path");

const 家 = path.resolve(__dirname, "..");
const 默认目录 = "D:/桌面/木婉清/runtime";
const 默认备份根 = "D:/备份文件夹";
const 默认天数 = 30;

const 离线判 = /离线|测试数据/;
const 日期判 = /(20\d{2})-(\d{2})-(\d{2})|(20\d{2})(\d{2})(\d{2})/;

function 补(n) {
  return String(n).padStart(2, "0");
}

/** 本机本地日期 'YYYY-MM-DD'（不碰 UTC，跨时区也不会差一天） */
function 本地日(d = new Date()) {
  return `${d.getFullYear()}-${补(d.getMonth() + 1)}-${补(d.getDate())}`;
}

function 本地时间(d = new Date()) {
  return `${补(d.getHours())}${补(d.getMinutes())}${补(d.getSeconds())}`;
}

/** 'YYYY-MM-DD' 往前退 n 天 */
function 退天(日, n) {
  const [y, m, d] = 日.split("-").map(Number);
  const t = new Date(y, m - 1, d);
  t.setDate(t.getDate() - n);
  return 本地日(t);
}

/** 从文件名取日期：'2026-12-04' 或 ''（取不到就当常驻文件，不动） */
function 文件名日(名) {
  const m = String(名).match(日期判);
  if (!m) return "";
  if (m[1]) return `${m[1]}-${m[2]}-${m[3]}`;
  return `${m[4]}-${m[5]}-${m[6]}`;
}

/**
 * 纯函数：只算清单，不碰盘上任何东西。
 * 返回 { 总数, 移出, 保留, 无日期, 离线件, 最老, 最新, 截止 }
 *   移出   跨天界外的（按日期升序）
 *   离线件 名字带离线/测试数据的（不看天数，也要出根目录）
 *   无日期 取不到日期的（不动）
 */
function 计划({ 目录, 天数 = 默认天数, 今天 = 本地日() }) {
  const 名们 = fs.readdirSync(目录).filter((n) => n.toLowerCase().endsWith(".json"));
  const 截止 = 退天(今天, Math.max(1, 天数) - 1);
  const 移出 = [];
  const 保留 = [];
  const 无日期 = [];
  const 离线件 = [];
  for (const 名 of 名们) {
    const 整 = path.join(目录, 名);
    let 字节 = 0;
    try {
      字节 = fs.statSync(整).size;
    } catch {
      continue; // 刚好被别人搬走/删了：不列入清单，执行时也不会碰它
    }
    const 件 = { 文件: 名, 日期: 文件名日(名), 字节 };
    if (离线判.test(名)) 离线件.push(件);
    else if (!件.日期) 无日期.push(件);
    else if (件.日期 < 截止) 移出.push(件);
    else 保留.push(件);
  }
  移出.sort((a, b) => (a.日期 + a.文件 < b.日期 + b.文件 ? -1 : 1));
  const 有日 = [...移出, ...保留].map((x) => x.日期);
  return {
    总数: 名们.length,
    截止,
    移出,
    保留,
    无日期,
    离线件,
    最老: 有日.length ? 有日.reduce((a, b) => (a < b ? a : b)) : "",
    最新: 有日.length ? 有日.reduce((a, b) => (a > b ? a : b)) : "",
  };
}

/** 同一天跑第二次不覆盖上一次的备份：目录已存在就加 -HHMMSS 后缀 */
function 唯一备份目录(根, 日) {
  const 基 = path.join(根, `${日}-木婉清runtime清理`);
  if (!fs.existsSync(基)) return 基;
  return path.join(根, `${日}-木婉清runtime清理-${本地时间()}`);
}

function 写证据({ 证据根, 模式, 目录, 天数, 今天, 算, 结果, 备份目录 }) {
  const 日 = 今天 || 本地日();
  const 目录们 = path.join(证据根, 日);
  fs.mkdirSync(目录们, { recursive: true });
  const 件 = path.join(目录们, `runtime清理-${本地时间()}.json`);
  const 正文 = {
    模式,
    时间: new Date().toISOString(),
    本机日期: 日,
    目录,
    天数,
    截止日期: 算.截止,
    总数: 算.总数,
    将移出数: 算.移出.length,
    移出数: 结果 ? 结果.已移出.length : 0,
    保留数: 算.保留.length,
    无日期不动数: 算.无日期.length,
    离线件数: 算.离线件.length,
    最老: 算.最老,
    最新: 算.最新,
    备份目录: 备份目录 || "",
    被移出清单: (结果 ? 结果.已移出 : 算.移出).map((x) => ({ 文件: x.文件, 日期: x.日期, 字节: x.字节 })),
    离线件清单: 算.离线件.map((x) => ({ 文件: x.文件, 字节: x.字节 })),
    无日期不动: 算.无日期.map((x) => ({ 文件: x.文件, 字节: x.字节 })),
    失败项: 结果 ? 结果.失败项 : [],
  };
  fs.writeFileSync(件, JSON.stringify(正文, null, 2) + "\n", "utf8");
  return 件;
}

/**
 * 搬：复制 → 核对（目标在、大小一致）→ 删源。任一份失败立即停手。
 * 用复制而不是 rename，是为了「核对没过时源还在」——rename 之后核对失败，源已经没了。
 */
function 执行({ 目录, 天数 = 默认天数, 今天 = 本地日(), 备份根 = 默认备份根, 证据根, 复制 = fs.copyFileSync }) {
  const 算 = 计划({ 目录, 天数, 今天 });
  const 备份目录 = 唯一备份目录(备份根, 今天);
  const 已移出 = [];
  const 失败项 = [];
  const 批次 = [
    ...算.移出.map((x) => ({ ...x, 子: "" })),
    ...算.离线件.map((x) => ({ ...x, 子: "离线" })),
  ];
  if (!批次.length) {
    return { 算, 备份目录: "", 已移出, 失败项, 证据: 证据根 ? 写证据({ 证据根, 模式: "执行", 目录, 天数, 今天, 算, 结果: { 已移出, 失败项 }, 备份目录: "" }) : "" };
  }

  // 目录 mtime 必须先记下来：看板的新鲜度判据取的就是「目录 mtime 与文件 mtime 取大」
  // （客服工作巡检/tui/检测.js 最新时间()）。搬文件会把目录 mtime 刷成现在，
  // 于是「今天��没跑」看起来像「刚刚跑过」——正是 #909 要防的看错。搬完原样还原。
  let 原时 = null;
  try {
    const s = fs.statSync(目录);
    原时 = { atime: s.atime, mtime: s.mtime };
  } catch {}

  fs.mkdirSync(备份目录, { recursive: true });
  for (const 件 of 批次) {
    const 源 = path.join(目录, 件.文件);
    const 目标目录 = 件.子 ? path.join(备份目录, 件.子) : 备份目录;
    const 目标 = path.join(目标目录, 件.文件);
    try {
      fs.mkdirSync(目标目录, { recursive: true });
      复制(源, 目标);
      if (!fs.existsSync(目标)) throw new Error("备份后目标不存在");
      const 目标字节 = fs.statSync(目标).size;
      if (目标字节 !== 件.字节) throw new Error(`备份大小不符：目标 ${目标字节} ≠ 源 ${件.字节}`);
      fs.unlinkSync(源);
      已移出.push(件);
    } catch (e) {
      失败项.push({ 文件: 件.文件, 原因: e && e.message ? e.message : String(e), 源还在: fs.existsSync(源) });
      break; // 停手：后面的不再搬
    }
  }
  // 不管中途有没有失败，目录 mtime 都还原（失败停手时也已删掉了几份，mtime 同样被刷过）
  if (原时) {
    try {
      fs.utimesSync(目录, 原时.atime, 原时.mtime);
    } catch {}
  }

  const 结果 = { 已移出, 失败项 };
  const 证据 = 证据根 ? 写证据({ 证据根, 模式: "执行", 目录, 天数, 今天, 算, 结果, 备份目录 }) : "";
  return { 算, 备份目录, 已移出, 失败项, 证据 };
}

// ── 命令行 ───────────────────────────────────────────────
function 取参(们) {
  const 参 = { 执行: false, 落证据: false, 天数: 默认天数, 目录: 默认目录, 备份根: 默认备份根, 证据根: path.join(家, "记录", "巡检", "证据") };
  for (let i = 0; i < 们.length; i++) {
    const a = 们[i];
    if (a === "--执行") 参.执行 = true;
    else if (a === "--落证据") 参.落证据 = true;
    else if (a === "--天数") 参.天数 = Number(们[++i]);
    else if (a === "--目录") 参.目录 = String(们[++i] || "");
    else if (a === "--备份根") 参.备份根 = String(们[++i] || "");
    else if (a === "--证据根") 参.证据根 = String(们[++i] || "");
    else if (a === "--帮助" || a === "-h") 参.帮助 = true;
    else throw new Error(`不认识的参数：${a}`);
  }
  if (参.帮助) return 参;
  if (!Number.isInteger(参.天数) || 参.天数 < 1) throw new Error("--天数 要给正整数（默认 30）");
  if (!参.目录) throw new Error("--目录 不能为空");
  return 参;
}

function 帮助() {
  console.log(`清 runtime 旧产物（默认干跑，不改任何文件）

  node 工具/清runtime.cjs                          干跑
  node 工具/清runtime.cjs --落证据                 干跑＋写一份证据 json
  node 工具/清runtime.cjs --执行                   复制到备份 → 核对 → 删源
  可选：--天数 N（默认 ${默认天数}） --目录 <路径>（默认 ${默认目录}）
        --备份根 <路径>（默认 ${默认备份根}） --证据根 <路径>

硬规矩：界内（含今天）一份不动；离线/测试数据不看天数一律出根；文件名无日期的不动。`);
}

function 主(argv) {
  const 参 = 取参(argv);
  if (参.帮助) {
    帮助();
    return 0;
  }
  let st;
  try {
    st = fs.statSync(参.目录);
  } catch {
    throw new Error(`目录不存在：${参.目录}\n  这份工具默认清自己的 runtime；要清别的项目，用 --目录 指过去（干跑不写）。`);
  }
  if (!st.isDirectory()) throw new Error(`不是目录：${参.目录}`);
  if (离线判.test(参.目录)) throw new Error(`拒绝清理「离线」目录：${参.目录}（那是证据，不是产物）`);

  const 今天 = 本地日();
  if (!参.执行) {
    const 算 = 计划({ 目录: 参.目录, 天数: 参.天数, 今天 });
    console.log(`清 runtime · 干跑（不改任何文件）`);
    console.log(`目录   ${参.目录}`);
    console.log(`天数   ${参.天数}（保留 ${算.截止} 起；这一天往后一份都不动，含今天）`);
    console.log(`总数   ${算.总数} 份 json（顶层，不含子目录）`);
    console.log(`将移出 ${算.移出.length} 份   保留 ${算.保留.length} 份   无日期不动 ${算.无日期.length} 份   离线件 ${算.离线件.length} 份`);
    console.log(`最老   ${算.最老 || "—"}   最新   ${算.最新 || "—"}`);
    if (算.移出.length) {
      console.log(`将移出清单（前 20，按日期升序）：`);
      for (const x of 算.移出.slice(0, 20)) console.log(`  ${x.日期}  ${x.文件}  ${x.字节} 字节`);
      if (算.移出.length > 20) console.log(`  … 其余 ${算.移出.length - 20} 份见证据 json`);
    }
    if (算.离线件.length) console.log(`离线件（不看天数，一并出根）：${算.离线件.map((x) => x.文件).join("、")}`);
    if (算.无日期.length) console.log(`无日期·不动（当常驻输入）：${算.无日期.map((x) => x.文件).join("、")}`);
    if (参.落证据) {
      const p = 写证据({ 证据根: 参.证据根, 模式: "干跑", 目录: 参.目录, 天数: 参.天数, 今天, 算 });
      console.log(`证据   ${p}`);
    } else {
      console.log(`证据   未写（干跑默认不动盘；要留档加 --落证据，--执行 会自动写）`);
    }
    return 0;
  }

  const 结果 = 执行({ 目录: 参.目录, 天数: 参.天数, 今天, 备份根: 参.备份根, 证据根: 参.证据根 });
  console.log(`清 runtime · 执行`);
  console.log(`目录   ${参.目录}`);
  console.log(`天数   ${参.天数}（保留 ${结果.算.截止} 起）`);
  console.log(`已移出 ${结果.已移出.length} 份   失败 ${结果.失败项.length} 份   保留 ${结果.算.保留.length} 份`);
  if (结果.备份目录) console.log(`备份   ${结果.备份目录}`);
  console.log(`证据   ${结果.证据}`);
  if (结果.失败项.length) {
    for (const x of 结果.失败项) console.error(`✗ ${x.文件}：${x.原因}（源${x.源还在 ? "还在" : "已不在"}）`);
    console.error(`已停手：后面的没搬。先查清这一份，再重跑。`);
    return 3;
  }
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = 主(process.argv.slice(2));
  } catch (e) {
    console.error("✗ " + (e && e.message ? e.message : e));
    process.exitCode = 2;
  }
}

module.exports = { 本地日, 退天, 文件名日, 计划, 执行, 取参, 默认目录, 默认天数 };
