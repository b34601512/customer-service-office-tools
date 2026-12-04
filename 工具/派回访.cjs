#!/usr/bin/env node
"use strict";
/**
 * 派回访 —— 「电话漏接 → 安排人回访 → 回访结果闭环」收成一条命令（#714；回访闭环 #941）
 *
 * 派单干什么（顺序固定，不能换）：
 *   ① 写「售后待办清单」一行（负责人 / 截止 / 来源都写进去）
 *   ② 私聊把这件事发给被派的人，并留痕
 *   ③ 私聊发不进去 → **立刻停**（不重试、不换人），打印「需确认后群发」的命令给木婉清
 *
 * 派单成功那一刻，台账里那行同时写 `回访状态=待回访`、`回访时限=派单当天 18:00`、`派单号`。
 * 回访结果只能由人用 `--回填` 追加，程序不推断「已回访」。
 *
 * 用法：
 *   派单：node 工具/派回访.cjs --电话 150****6247 --客户 "襄阳 外卖单" --派 柯某某 --派id woXXXX \
 *         --来源 "2026-11-09 电话漏接巡检 黎路遥叫" [--截止 "2026-11-09 23:59:59"] [--备注 "排队91秒"] [--干]
 *   回填：node 工具/派回访.cjs --回填 --电话 13800000001 --状态 已回访 --回访人 李某某 \
 *         [--回访时间 "2026-12-02 10:30:00"] [--备注 "客户已处理"] [--待办id EKF9kn] [--干]
 *   超时：node 工具/派回访.cjs --超时提醒 [--现在 "2026-12-04 18:05:00"] [--待发文件 <path>] [--干]
 *
 * 回填状态只认三种：已回访 / 客户未接通 / 已放弃（必须写 --原因）。
 * 超时提醒**不发任何消息**：只把正文写进 `记录/巡检/证据/<日期>/待发-941-回访提醒.md`，由木婉清发；
 *   同一单靠台账字段 `已提醒于` 防重复，只提醒一次。不做定时轮询、不加开机自启。
 *
 * 退 出 码：0 全成｜2 参数/前置不合格（什么都没做）｜3 写待办/回填/待发文件失败
 *           4 私聊发不进去（需确认后群发）｜5 私聊其它失败
 *
 * 为什么这么设计（别改成"聪明一点"）：
 *   - **不查值班、不猜负责人**：黎路遥 2026-11-05 定过"默认查值班"，但这条流程是"黎路遥指名派人"，
 *     所以这里必须显式给 --派 和 --派id；少一个就退 2。两个一起给还有个用处：能和 人.local.json
 *     对上——对不上说明名字和 userid 不是同一个人，宁可不发，也不把客户电话发给另一个人。
 *   - **私聊失败一律停**：重试会重复弹窗、换人会把活派给不在场的人。停 + 报，由木婉清找黎路遥定。
 *   - **群发只打印命令，不代发**：群发要求精确群名 + ≥8 字理由 + 一次性路由票（共享消息流硬锁），
 *     而且这条流程要求"黎路遥确认后才群通知"。工具自己发＝绕过确认。
 *   - **干跑与真跑分离**：--干 只打印将要写什么、发给谁、正文长什么样，不碰文档、不发消息。
 *
 * 关于 846607（写死前先看这条）：
 *   本机台账（木婉清 工具/企微/.state/发消息台账.jsonl，2026-11-04）里平台的原文是
 *   `aibot send msg frequency limit exceeded` —— 是 aibot 的发送频率/额度上限，
 *   **不是"对方没跟机器人说过话"**。所以这里不按原因分叉，只按事实分叉：发不进去就停；
 *   回执原文照打出来，别替平台编原因。
 */
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const 仓库根 = path.resolve(__dirname, "..");
const 写待办 = path.join(__dirname, "售后待办", "写售后待办.cjs");
const 勾完成 = path.join(__dirname, "售后待办", "勾完成.cjs");
// 台账是回访状态的唯一真源（5号 呼损页只读它，不另存一份）。测试/换机用环境变量指路。
const 台账目录 = process.env.派回访_台账目录 ? path.resolve(process.env.派回访_台账目录) : path.join(__dirname, ".state");
const 台账文件 = process.env.派回访台账 ? path.resolve(process.env.派回访台账) : path.join(台账目录, "派回访台账.jsonl");
const 待发根 = process.env.派回访_待发根 ? path.resolve(process.env.派回访_待发根) : "D:/桌面/木婉清/记录/巡检/证据";
// 企微消息流在本机的位置（仓库里没有：它跟着木婉清的窗走）。要换机器就改这里或给环境变量。
const 企微工具 = process.env.派回访_企微工具 || "D:/桌面/木婉清/工具/企微";
const 发企微 = path.join(企微工具, "发企微.cjs");
const 人表 = path.join(企微工具, "人.local.json");

const 回填状态们 = ["已回访", "客户未接通", "已放弃"];

function 用法() {
  console.log(`派回访 —— 电话漏接 → 写售后待办 + 私聊派 + 回访回填 + 超时提醒

派单：
  node 工具/派回访.cjs --电话 <号码> --客户 <谁/哪单> --派 <人名> --派id <userid> --来源 <≥8字>
                       [--截止 "<YYYY-MM-DD HH:mm:ss>"] [--备注 <补充>] [--干]

回填（状态只能人给，脚本不猜）：
  node 工具/派回访.cjs --回填 --电话 <号码> --状态 <${回填状态们.join("|")}>
                       [--回访人 <名字>] [--回访时间 "<YYYY-MM-DD HH:mm:ss>"]
                       [--原因 <放弃原因>] [--备注 <补充>] [--待办id <记录号>] [--干]
  说明：已回访 / 客户未接通 必须给 --回访人；已放弃 必须给 --原因。
        有 --待办id（或台账里派单行带了记录号）时，回填后自动勾完成企微售后待办。

超时提醒（只生成本地待发正文，不发消息）：
  node 工具/派回访.cjs --超时提醒 [--现在 "<YYYY-MM-DD HH:mm:ss>"] [--待发文件 <path>] [--干]

退出码：0 全成｜2 参数/前置不合格｜3 写待办/回填/待发文件失败｜4 私聊发不进（需确认后群发）｜5 私聊其它失败`);
}

function 解析(argv) {
  const o = { 干: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = String(argv[i] || "");
    if (a === "--help" || a === "-h") o.help = true;
    else if (a === "--干") o.干 = true;
    else if (a === "--回填") o.回填 = true;
    else if (a === "--超时提醒") o.超时提醒 = true;
    else if (a === "--电话") o.电话 = String(argv[++i] || "").trim();
    else if (a === "--客户") o.客户 = String(argv[++i] || "").trim();
    else if (a === "--派") o.派 = String(argv[++i] || "").trim();
    else if (a === "--派id") o.派id = String(argv[++i] || "").trim();
    else if (a === "--来源") o.来源 = String(argv[++i] || "").trim();
    else if (a === "--截止") o.截止 = String(argv[++i] || "").trim();
    else if (a === "--备注") o.备注 = String(argv[++i] || "").trim();
    else if (a === "--状态") o.状态 = String(argv[++i] || "").trim();
    else if (a === "--回访人") o.回访人 = String(argv[++i] || "").trim();
    else if (a === "--回访时间") o.回访时间 = String(argv[++i] || "").trim();
    else if (a === "--原因") o.原因 = String(argv[++i] || "").trim();
    else if (a === "--待办id") o.待办id = String(argv[++i] || "").trim();
    else if (a === "--现在") o.现在 = String(argv[++i] || "").trim();
    else if (a === "--待发文件") o.待发文件 = String(argv[++i] || "").trim();
    else throw new Error(`不认识的参数：${a}（不认识的开关一律拒收，免得被当成正文发出去）`);
  }
  return o;
}

/** 本地时间字符串；台账里的 `at` 是 ISO（UTC），人看的字段用本地时间。 */
function 本地时间(d = new Date()) {
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function 本地日(d = new Date()) {
  return 本地时间(d).slice(0, 10);
}

function 解析本地时间(文本) {
  const 匹配 = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(String(文本 || "").trim());
  if (!匹配) return null;
  const d = new Date(+匹配[1], +匹配[2] - 1, +匹配[3], +匹配[4], +匹配[5], +匹配[6], 0);
  return Number.isNaN(d.getTime()) ? null : d;
}

function 解析ISO(文本) {
  const d = new Date(String(文本 || ""));
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 约定回访时限：派单当天 18:00（老板 2026-12-02 口径）。
 *  18:00 后派的算次日 18:00——不然刚派出去一秒钟就「超时」，提醒会变成刷屏。 */
function 回访时限(d = new Date()) {
  const 截止 = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 18, 0, 0, 0);
  if (d >= 截止) 截止.setDate(截止.getDate() + 1);
  return 本地时间(截止);
}

function 本地日时(d = new Date()) {
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} 23:59:59`;
}

/** 参数与前置条件。任何一条不满足：退 2，什么都不做。 */
function 校验(o) {
  const 缺 = [];
  if (!o.电话) 缺.push("--电话");
  if (!o.客户) 缺.push("--客户");
  if (!o.派) 缺.push("--派 <人名>");
  if (!o.派id) 缺.push("--派id <userid>");
  if (!o.来源) 缺.push("--来源");
  if (缺.length) throw new Error(`缺参数：${缺.join("、")}（派给谁必须显式给名字和 userid，工具不查值班、不猜）`);
  if (!/^\d{5,20}$/.test(o.电话)) throw new Error(`--电话 要是数字：${o.电话}`);
  if (o.来源.length < 8) throw new Error(`--来源 至少 8 个字（要看出「哪天、哪项巡检、谁叫的」）：现在 ${o.来源.length} 个`);
  if (o.截止 && !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(o.截止)) throw new Error(`--截止 格式要 "YYYY-MM-DD HH:mm:ss"：${o.截止}`);

  // 名字和 userid 必须是同一个人：如果这里对不上，下一步就会把客户电话私聊给另一个人。
  //   ⚠ 两套系统的叫法不一样：待办表的负责人要“柯崇婷”，人.local.json 里写的是“柯崇婷（售后）”。
  //     所以这里允许「精确相等」或「提示后缀（…）」两种，但**必须只命中一人**，并且命中的 id 要等于 --派id。
  let 表 = {};
  try { 表 = JSON.parse(fs.readFileSync(人表, "utf8")); } catch { throw new Error(`读不到本机人名表：${人表}（企微消息流不在本机？可用环境变量 派回访_企微工具 指路）`); }
  const 候选 = Object.entries(表).filter(([k, v]) =>
    !k.startsWith("_") && /^wo[A-Za-z0-9_-]{10,}$/.test(k) &&
    (String(v).trim() === o.派 || String(v).trim().startsWith(`${o.派}（`)));
  if (候选.length !== 1) {
    const 名单 = Object.entries(表).filter(([k]) => /^wo[A-Za-z0-9_-]{10,}$/.test(k)).map(([, v]) => v).join("、");
    throw new Error(`本机人名表里「${o.派}」命中 ${候选.length} 人（要精确到唯一）。表里现有：${名单 || "（空）"}`);
  }
  const [真id, 私聊名] = 候选[0];
  if (真id !== o.派id) throw new Error(`名字和 userid 对不上：--派「${o.派}」→「${私聊名}」的 id 是 ${真id}，不是 ${o.派id}。宁可不发，也不把客户电话发给另一个人`);
  return { 私聊名: String(私聊名).trim() };
}

/** 干跑/真跑都打印这一段：将要做什么，人一眼能核对 */
function 打印计划(o, 待办正文, 私聊正文, 截止, 私聊名) {
  console.log("── 将要做的事 ──");
  console.log(`① 写「售后待办清单」一行：${待办正文}`);
  console.log(`   负责人：${o.派}（${o.派id}）　截止：${截止}`);
  console.log(`② 私聊给「${私聊名}」：`);
  for (const 行 of 私聊正文.split("\n")) console.log(`   | ${行}`);
}

/** 企微 CLI 在哪：先试 Windows 上 npm 全局默认目录，再问 `npm root -g`（不在两处各抄一份写死路径） */
function 找企微CLI() {
  const 候选 = [];
  if (process.env.APPDATA) 候选.push(path.join(process.env.APPDATA, "npm", "node_modules", "@wecom", "cli", "bin", "wecom.js"));
  const p = 候选.find((x) => fs.existsSync(x));
  if (p) return p;
  // 用一整条命令字符串，不用 argv 数组 + shell（Node 22 会对那种写法报 DEP0190）
  const r = spawnSync("npm root -g", { encoding: "utf8", shell: true, timeout: 60000 });
  const 根 = String(r.stdout || "").trim();
  if (!根) return null;
  const q = path.join(根, "@wecom", "cli", "bin", "wecom.js");
  return fs.existsSync(q) ? q : null;
}

/** 只读预检：文档读得到吗（850003＝授权过期，今天这表谁也写不了） */
function 验文档可达() {
  let 表cfg;
  try {
    表cfg = require(path.join(__dirname, "售后待办", "写售后待办.cjs"));
  } catch (e) {
    return { ok: false, 说明: `加载写售后待办失败：${e.message}` };
  }
  let docid, sheet;
  try {
    ({ docid, sheet } = 表cfg.读表配置());
  } catch (e) {
    return { ok: false, 说明: `拿不到 docid：${e.message}` };
  }
  if (!docid) return { ok: false, 说明: "拿不到 docid（本机配置 工具/售后待办/售后待办.local.json 或环境变量 WECOM_售后待办DOCID）" };
  const cli = 找企微CLI();
  if (!cli) return { ok: true, 跳过: true, 说明: "找不到 @wecom/cli，没做授权预检（写的时候失败会按 850003 报）" };
  const r = spawnSync(process.execPath, [cli, "smartsheet", "records", "list", "--docid", docid, "--sheet-title", sheet || 表cfg.SHEET, "--limit", "1"], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  const 字样 = `${r.stdout || ""}${r.stderr || ""}`.trim();
  if (r.status === 0) return { ok: true };
  if (字样.includes("850003")) return { ok: false, 权限过期: true, 说明: "文档权限过期（850003）" };
  return { ok: false, 说明: 字样.slice(0, 300) };
}

/** 台账是追加写的：只读整份，坏行跳过，不改写原文件。 */
function 读台账(文件) {
  const p = 文件 || 台账文件;
  if (!fs.existsSync(p)) return [];
  let 文本 = "";
  try { 文本 = fs.readFileSync(p, "utf8"); } catch { return []; }
  const 行们 = [];
  for (const 行 of 文本.split("\n")) {
    if (!行.trim()) continue;
    try {
      const 记录 = JSON.parse(行);
      if (记录 && typeof 记录 === "object") 行们.push(记录);
    } catch { /* 坏行不参与判断，也不替它编状态 */ }
  }
  return 行们;
}

/** 必须成功的追加（回填/提醒用）：写不进去要让调用方看见，不能静默。 */
function 追加台账(行, 文件) {
  const p = 文件 || 台账文件;
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.appendFileSync(p, JSON.stringify(行) + "\n", "utf8");
}

/** 派单主流程的台账：写不进去不改变派单结果（消息已经发出去了），但要返回 false 让调用方提醒。 */
function 写台账(行, 文件) {
  try {
    追加台账({ at: new Date().toISOString(), ...行 }, 文件);
    return true;
  } catch {
    return false;
  }
}

function 规范电话(值) {
  return String(值 || "").replace(/\D/g, "");
}

function 是派单成功(记录) {
  return Number(记录.退出码 || 0) === 0 && String(记录.阶段 || "") === "私聊" && String(记录.结果 || "") === "已发";
}

/** 派单号：新记录显式带；旧记录按「待办记录号 → 电话@派单时间」现算，保证回填能对上同一单。 */
function 取单号(记录) {
  const 显式 = String(记录.派单号 || "").trim();
  if (显式) return 显式;
  const 待办 = String(记录.待办id || "").trim();
  if (待办) return 待办;
  const 电话 = 规范电话(记录.电话);
  const 时间 = String(记录.at || "").trim();
  return 电话 && 时间 ? `${电话}@${时间}` : "";
}

function 建索引(记录们) {
  const 派单 = new Map();
  const 状态 = new Map();
  const 提醒 = new Map();
  for (const 记录 of 记录们) {
    const 电话 = 规范电话(记录.电话);
    if (电话 && 是派单成功(记录)) 派单.set(电话, 记录);
    const 键 = 取单号(记录);
    if (!键) continue;
    if (记录.回访状态) 状态.set(键, 记录);
    if (记录.已提醒于) 提醒.set(键, 记录);
  }
  return { 派单, 状态, 提醒 };
}

function 派单记录(记录们, 电话) {
  const 号 = 规范电话(电话);
  let 命中 = null;
  for (const 记录 of 记录们) {
    if (规范电话(记录.电话) === 号 && 是派单成功(记录)) 命中 = 记录;
  }
  return 命中;
}

/** 某号码最近一次派单的当前回访状态；没有派单 → 未派单，旧记录没状态 → 未知。 */
function 当前回访(电话, 索引) {
  const 派单 = 索引.派单.get(规范电话(电话)) || null;
  if (!派单) return { 状态: "未派单", 派单: null, 记录: null };
  const 键 = 取单号(派单);
  const 记录 = (键 && 索引.状态.get(键)) || null;
  return { 状态: 记录 ? String(记录.回访状态) : String(派单.回访状态 || "未知"), 派单, 记录 };
}

function 校验回填(o) {
  if (!o.电话 || !/^\d{5,20}$/.test(o.电话)) throw new Error(`--电话 要是数字：${o.电话 || "（空）"}`);
  if (!回填状态们.includes(o.状态)) throw new Error(`--状态 只能是 ${回填状态们.join(" / ")}：现在「${o.状态 || "（空）"}」`);
  if ((o.状态 === "已回访" || o.状态 === "客户未接通") && !o.回访人) throw new Error(`${o.状态} 必须给 --回访人（谁打的这通回访电话）`);
  if (o.状态 === "已放弃" && !o.原因) throw new Error("已放弃 必须给 --原因（为什么放弃）");
  if (o.状态 !== "已放弃" && o.原因) throw new Error("--原因 只用于「已放弃」；其它补充请用 --备注");
  if (o.回访时间 && !解析本地时间(o.回访时间)) throw new Error(`--回访时间 格式要 "YYYY-MM-DD HH:mm:ss"：${o.回访时间}`);
}

/** 调「勾完成」按记录号勾选；只改是否完成，匹配不到就拒绝（不试试这个试试那个）。 */
function 跑勾完成(待办id) {
  const r = spawnSync(process.execPath, [勾完成, "--记录号", 待办id], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  const 输出 = `${r.stdout || ""}${r.stderr || ""}`.trim();
  return { 成功: r.status === 0, 退出码: r.status === 0 ? 0 : 3, 说明: 输出.slice(0, 500) || `退出码 ${r.status}` };
}

/**
 * 回填一条回访结果。
 * 先落状态、再勾待办：状态是事实，勾待办失败不能让事实丢了；勾失败会明确报出来。
 */
function 跑回填(o, 依赖) {
  const d = 依赖 || {};
  const 读 = d.读台账 || 读台账;
  const 写 = d.追加台账 || 追加台账;
  const 勾 = d.跑勾完成 || 跑勾完成;
  const 现在 = d.现在 || new Date();

  try { 校验回填(o); } catch (e) { console.error(`✗ ${e.message}`); return 2; }

  const 记录们 = 读(d.台账文件);
  const 派单 = 派单记录(记录们, o.电话);
  if (!派单) {
    console.error(`✗ 台账里没有 ${o.电话} 的派单成功记录：先派单，再回填（不替没派过的号码编状态）`);
    return 2;
  }

  const 派单号 = 取单号(派单);
  const 待办id = String(o.待办id || 派单.待办id || "").trim();
  const 回访时间 = o.回访时间 || 本地时间(现在);
  const 行 = {
    电话: o.电话,
    客户: String(派单.客户 || ""),
    派单号,
    待办id,
    阶段: "回访",
    回访状态: o.状态,
    回访人: o.回访人 || "",
    回访时间,
    原因: o.原因 || "",
    备注: o.备注 || "",
    来源: String(派单.来源 || ""),
  };

  console.log("── 将要做的事 ──");
  console.log(`① 台账追加：${o.电话}（${行.客户 || "未写客户"}）→ ${o.状态}${o.回访人 ? `｜${o.回访人}` : ""}${o.原因 ? `｜${o.原因}` : ""}`);
  console.log(`   派单号：${派单号}　回访时间：${回访时间}`);
  console.log(`② 勾完成企微售后待办：${待办id || "（这单没有待办记录号，跳过）"}`);
  if (o.干) { console.log("\n（--干：上面只是计划，没写台账、没勾待办）"); return 0; }

  try {
    写({ at: 现在.toISOString(), ...行 }, d.台账文件);
  } catch (e) {
    console.error(`✗ 台账写不进去，回访状态没有保存：${e && e.message ? e.message : e}`);
    return 3;
  }
  console.log(`✓ 回访状态已记：${o.状态}`);

  if (!待办id) return 0;

  const 结果 = 勾(待办id, d);
  try {
    写({
      at: new Date().toISOString(),
      电话: o.电话,
      派单号,
      待办id,
      阶段: "待办勾完成",
      结果: 结果.成功 ? "已勾完成" : String(结果.说明 || "失败"),
      退出码: 结果.成功 ? 0 : 3,
    }, d.台账文件);
  } catch { /* 状态已经落账；勾完成结果写不进去只影响留痕 */ }

  if (!结果.成功) {
    console.error(`✗ 回访状态已记，但勾完成待办 ${待办id} 失败（退出码 ${结果.退出码 || 3}）：`);
    console.error(String(结果.说明 || "").slice(0, 800) || "（没有输出）");
    console.error("  → 状态没丢；待办请在企微里手工勾，或修好权限后用同一条 --回填 再跑一次（状态会再追加一行，页面取最新）。");
    return 3;
  }

  console.log(`✓ 已勾完成企微售后待办：${待办id}`);
  return 0;
}

/** 超过回访时限（默认派单当天 18:00）仍为「待回访」，且台账里没有 `已提醒于` 的单。 */
function 找超时未回访(记录们, 现在) {
  const 索引 = 建索引(记录们);
  const 超时们 = [];
  for (const [电话, 派单] of 索引.派单) {
    const 键 = 取单号(派单);
    const 状态记录 = (键 && 索引.状态.get(键)) || 派单;
    if (String(状态记录.回访状态 || "") !== "待回访") continue;

    const 时限文本 = String(状态记录.回访时限 || 派单.回访时限 || "").trim();
    let 时限 = 解析本地时间(时限文本);
    if (!时限) {
      const 派单时 = 解析ISO(派单.at);
      if (派单时) 时限 = 解析本地时间(`${本地日(派单时)} 18:00:00`);
    }
    if (!时限 || 现在 < 时限) continue;
    if (键 && 索引.提醒.has(键)) continue;

    超时们.push({ 电话, 派单, 状态记录, 键, 时限, 时限文本: 时限文本 || `${本地日(时限)} 18:00:00` });
  }
  超时们.sort((a, b) => a.时限 - b.时限 || a.电话.localeCompare(b.电话));
  return 超时们;
}

function 默认待发文件(现在 = new Date()) {
  return path.join(待发根, 本地日(现在), "待发-941-回访提醒.md");
}

function 追加待发文件(文件, 正文) {
  fs.mkdirSync(path.dirname(文件), { recursive: true });
  if (fs.existsSync(文件)) fs.appendFileSync(文件, `\n\n---\n\n${正文}`, "utf8");
  else fs.writeFileSync(文件, 正文, "utf8");
}

function 派单说明行(项) {
  const 派单时 = 解析ISO(项.派单.at);
  const 时 = 派单时
    ? `${String(派单时.getMonth() + 1).padStart(2, "0")}-${String(派单时.getDate()).padStart(2, "0")} ${String(派单时.getHours()).padStart(2, "0")}:${String(派单时.getMinutes()).padStart(2, "0")}`
    : String(项.派单.at || "");
  return `${项.电话}（${String(项.派单.客户 || "未写客户")}）｜派单 ${时}｜时限 ${项.时限文本}｜售后待办 ${String(项.派单.待办id || "—")}`;
}

/** 待发正文：写清发给谁、哪条单、时限；脚本只写文件，不调用任何发消息工具。 */
function 建待发正文(超时们, 现在) {
  const 按人 = new Map();
  for (const 项 of 超时们) {
    const 人 = String(项.派单.派 || "").trim() || "（未写派单人）";
    if (!按人.has(人)) 按人.set(人, []);
    按人.get(人).push(项);
  }

  const 私聊段 = [];
  for (const [人, 项们] of 按人) {
    const 派id = String(项们[0].派单.派id || "").trim();
    const 正文 = [
      "【回访超时】以下电话漏接派单过了约定时限（18:00）仍未回访，请今天内回访：",
      ...项们.map((项, i) => `${i + 1}. ${派单说明行(项)}`),
      "回访完回我一句：已回访／客户未接通／已放弃（+原因）。",
    ].join("\n");
    私聊段.push(
      `### 收件人：${人}${派id ? `（${派id}）` : ""}`,
      "",
      "```",
      正文,
      "```",
      "",
    );
  }

  const 群正文 = [
    `【回访超时】${[...按人.keys()].map((人) => `@${人}`).join(" ")} 以下电话漏接派单过了约定时限仍未回访，请今天内处理：`,
    ...超时们.map((项, i) => `${i + 1}. ${派单说明行(项)}`),
    "回访后请在群里回一句结果。",
  ].join("\n");

  return [
    `# 待发 · #941 回访超时提醒（${本地时间(现在)} 生成）`,
    "",
    "> 由 `派回访.cjs --超时提醒` 生成；脚本不发任何消息。请木婉清按下面两段发，发完把本文件移到 `已发/` 或删掉。",
    "> 台账里这几单已经写了 `已提醒于`，再跑不会重复生成。",
    "",
    "## 一、私聊（发给派单人）",
    "",
    ...私聊段,
    "## 二、售后群（只 @ 一次）",
    "",
    "群名：售后群",
    "",
    "```",
    群正文,
    "```",
    "",
  ].join("\n");
}

/**
 * 超时提醒：只生成待发文件 + 在台账写 `已提醒于`；不私聊、不发群、不重试。
 * `--现在` 只为复跑/单测，不给就按当前时间。
 */
function 跑超时提醒(o, 依赖) {
  const d = 依赖 || {};
  const 读 = d.读台账 || 读台账;
  const 写 = d.追加台账 || 追加台账;
  const 写文件 = d.写待发文件 || 追加待发文件;
  const 现在 = o.现在 ? 解析本地时间(o.现在) : (d.现在 || new Date());
  if (!现在 || Number.isNaN(现在.getTime())) {
    console.error(`✗ --现在 格式要 "YYYY-MM-DD HH:mm:ss"：${o.现在}`);
    return 2;
  }

  const 记录们 = 读(d.台账文件);
  const 超时们 = 找超时未回访(记录们, 现在);
  const 文件 = o.待发文件 ? path.resolve(o.待发文件) : 默认待发文件(现在);

  if (!超时们.length) {
    console.log("✓ 没有超过 18:00 仍未回访的「待回访」单，不生成待发文件。");
    return 0;
  }

  const 正文 = 建待发正文(超时们, 现在);
  if (o.干) {
    console.log(`── 将写待发文件：${文件}（${超时们.length} 单）──`);
    console.log(正文);
    console.log("\n（--干：没写文件、没写台账；脚本本来也不发消息）");
    return 0;
  }

  try {
    写文件(文件, 正文, d);
  } catch (e) {
    console.error(`✗ 待发文件写不进去：${e && e.message ? e.message : e}`);
    return 3;
  }

  let 写账失败 = "";
  for (const 项 of 超时们) {
    try {
      写({
        at: 现在.toISOString(),
        电话: 项.电话,
        客户: String(项.派单.客户 || ""),
        派: String(项.派单.派 || ""),
        派id: String(项.派单.派id || ""),
        待办id: String(项.派单.待办id || ""),
        派单号: 项.键,
        阶段: "回访提醒",
        已提醒于: 现在.toISOString(),
        提醒文件: 文件,
        退出码: 0,
      }, d.台账文件);
    } catch (e) {
      写账失败 = e && e.message ? e.message : String(e);
      break;
    }
  }

  console.log(`✓ 已生成待发正文：${文件}（${超时们.length} 单）`);
  console.log("  脚本没有发任何消息；请木婉清按文件里的私聊段和售后群段发。");
  if (写账失败) {
    console.error(`✗ 待发文件已写，但台账「已提醒于」没写进去（下次会重复生成）：${写账失败}`);
    return 3;
  }
  return 0;
}

function 主() {
  const o = 解析(process.argv.slice(2));
  if (o.help) { 用法(); return 0; }
  if (o.超时提醒) return 跑超时提醒(o);
  if (o.回填) return 跑回填(o);

  const { 私聊名 } = 校验(o);

  const 截止 = o.截止 || 本地日时();
  const 待办正文 = `[${o.来源}] 回访 ${o.电话}（${o.客户}）${o.备注 ? `｜${o.备注}` : ""}`;
  const 私聊正文 = [
    `【回访派单】${o.客户}　${o.电话}`,
    `来源：${o.来源}`,
    `截止：${截止}`,
    "回访完回我一句结果（已联系／未接通／已约时间）。",
  ].join("\n");

  打印计划(o, 待办正文, 私聊正文, 截止, 私聊名);
  if (o.干) { console.log("\n（--干：上面只是计划，没写表、没发消息）"); return 0; }

  // ① 写待办：先验文档可达，再写（权限过期就别写半截）
  const 验 = 验文档可达();
  if (验.跳过) console.error(`\n⚠ ${验.说明}`);
  if (!验.ok) {
    console.error(`\n✗ 写待办这一步过不去：${验.说明}`);
    if (验.权限过期) console.error("  850003 是文档权限过期，只能黎路遥重新授权；不是工具坏了。今天**没写表、没发消息**。");
    写台账({ 电话: o.电话, 客户: o.客户, 派: o.派, 派id: o.派id, 来源: o.来源, 阶段: "验文档", 结果: 验.说明, 退出码: 3 });
    return 3;
  }
  const 写r = spawnSync(process.execPath, [写待办, "--content", 待办正文, "--owner", o.派id, "--owner-name", o.派, "--deadline", 截止], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  const 写字样 = `${写r.stdout || ""}${写r.stderr || ""}`;
  if (写r.status !== 0 || /"回读命中":\s*false/.test(写字样)) {
    const 权 = 写字样.includes("850003");
    console.error(`\n✗ 写售后待办失败（退出码 ${写r.status}）${权 ? "：文档权限过期 850003" : ""}`);
    console.error(写字样.trim().slice(0, 600));
    console.error("  → 待办没写成，**没有往下发私聊**（先有记录，再派人；不然又是「只发了消息、查不到记录」）。");
    写台账({ 电话: o.电话, 客户: o.客户, 派: o.派, 派id: o.派id, 来源: o.来源, 阶段: "写待办", 结果: 权 ? "850003 权限过期" : `退出码 ${写r.status}`, 退出码: 3 });
    return 3;
  }
  const 待办id = (写字样.match(/"新行id"\s*:\s*"([^"]+)"/) || [])[1] || "";
  console.log(`\n✓ 售后待办已写入${待办id ? `（记录 ${待办id}）` : ""}，回读命中`);

  // ② 私聊：一次，不重试
  const 正文文件 = path.join(台账目录, `私聊-${o.电话}-${Date.now()}.txt`);
  fs.mkdirSync(台账目录, { recursive: true });
  fs.writeFileSync(正文文件, 私聊正文, "utf8");
  const 发r = spawnSync(process.execPath, [发企微, "--人", 私聊名, "--file", 正文文件, "--send"], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024, cwd: 企微工具 });
  const 发字样 = `${发r.stdout || ""}${发r.stderr || ""}`.trim();
  const 频限 = 发字样.includes("846607");

  if (发r.status === 0) {
    console.log(`✓ 已私聊发给「${私聊名}」`);
    // 派单成功这一刻才算「待回访」；派单号让回填能准确落到这一单上。
    const 派单时 = new Date().toISOString();
    const 派单号 = 待办id || `${o.电话}@${派单时}`;
    const 记账 = 写台账({
      at: 派单时,
      电话: o.电话,
      客户: o.客户,
      派: o.派,
      派id: o.派id,
      来源: o.来源,
      待办id,
      派单号,
      回访状态: "待回访",
      回访时限: 回访时限(),
      阶段: "私聊",
      结果: "已发",
      退出码: 0,
    });
    if (!记账) {
      console.error("⚠ 私聊已发，但台账没写进去：呼损页看不到这单的「待回访」，请检查 .state 目录权限（不重发消息，避免重复派单）。");
    }
    return 0;
  }

  console.error(`\n✗ 私聊没发出去（退出码 ${发r.status}）${频限 ? "：回执里是 846607" : ""}`);
  console.error(发字样.slice(0, 600) || "（没有输出）");
  if (频限) console.error("  846607 按本机台账的原文是「aibot send msg frequency limit exceeded」＝aibot 发送频率/额度上限，不是「对方没跟机器人说过话」。以回执原文为准。");
  console.error("  → 按规矩停在这里：不重试、不换人。要不要群通知，由木婉清找黎路遥确认。");
  console.error("\n需确认后群发（先预览，确认了再加 --send；群名必须精确，不许填编号/chatid）：");
  const 群理由 = `${o.派}私聊未通，黎路遥确认改群通知（客户电话需转达）`;
  console.error(`  cd "${企微工具}"`);
  console.error(`  node 发企微.cjs --群 "售后群" --理由 "${群理由}" --例外 "私聊 846607，黎路遥已确认群通知" --text "【回访派单】${o.客户} ${o.电话}，请${o.派}今天回访，回话请私聊木婉清"`);
  console.error(`  （核对无误再在末尾加 --send）`);
  写台账({ 电话: o.电话, 客户: o.客户, 派: o.派, 派id: o.派id, 来源: o.来源, 待办id, 阶段: "私聊", 结果: 频限 ? "846607 频率/额度上限" : `退出码 ${发r.status}`, 退出码: 频限 ? 4 : 5 });
  return 频限 ? 4 : 5;
}

if (require.main === module) {
  try {
    process.exitCode = 主();
  } catch (e) {
    console.error("✗ " + (e && e.message ? e.message : e));
    process.exitCode = 2;
  }
}
module.exports = {
  解析,
  校验,
  本地日时,
  本地时间,
  本地日,
  解析本地时间,
  回访时限,
  验文档可达,
  找企微CLI,
  读台账,
  追加台账,
  取单号,
  建索引,
  派单记录,
  当前回访,
  校验回填,
  跑回填,
  找超时未回访,
  建待发正文,
  跑超时提醒,
};
