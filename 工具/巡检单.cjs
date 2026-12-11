#!/usr/bin/env node
// 每日巡检单：把老板口述的巡检流程固化成一张单子，按棒走、不靠记。
//
// 为什么有它（老板 2026-11-19 17:5x 原话）：「你看下以后这些流程是否可以工具号，免得每次文档容易漏」。
// 起因：当天漏了单子第 12 条（发票巡检要交棒给 05 号李沅芷），因为单子只存在于企微消息的引用里。
//
// 2026-12-01 补「可核验」（老板：一天漏四笔——1号该起没起、发票项被改成「留档不跑」、一条 10-13 的令压了
// 43 天、客服侧群里一次都没艾特。根因不是人笨，是「全靠人照文档做，没有东西能证明这步真做了」）：
//   `--查` 逐项机器核验，三态：✔ 真核过（进程/文件/退出码/群发记录对得上）｜○ 只有口供（人勾了，没产物）｜☐ 未跑
//   一项一行证据；核不到就写核不到，不让「我记得做了」混过去。
//   核验结果连「逐项」一起落 记录/巡检/核验-<日>.json，总看板表格每行的「程序跑完」只读这一份
//   （2026-12-07 合并两套进度：不再看 --勾 的旧账，机器核到才算完）。
//
// 用法：
//   node 工具/巡检单.cjs                      # 今天走到哪：每项状态 + 当前该谁
//   node 工具/巡检单.cjs --查                 # 机器核验：✔/○/☐ + 每项证据一行
//   node 工具/巡检单.cjs --查 --确认改单       # 单子少项/改名后确认（不确认就不许继续核）
//   node 工具/巡检单.cjs --勾 6 --备注 "未退回 5 行"   # 打勾（可写备注）
//   node 工具/巡检单.cjs --开跑 2 --备注 "9号在采"    # 标「进行中」（总看板显 ⏳）；跑完 --勾 自动盖掉
//   node 工具/巡检单.cjs --勾 7 --退出码 0     # 退出码类项：把真跑出来的码记上，--查 才认
//   node 工具/巡检单.cjs --交 2               # 打第 2 棒：交接给李沅芷（打印私信正文，不代发）
//   node 工具/巡检单.cjs --交 3               # 第 3 棒是老板自己派，这里只提示
//   node 工具/巡检单.cjs --重置               # 清掉今天的记录（重跑当天用）
//   node 工具/巡检单.cjs --单子               # 只打印单子定义（含机器核/靠人核）
//
// 退出码（--查）：0＝机器可核的项全 ✔｜1＝单子少项或改名没确认（拦下，不核）｜2＝有 ☐ 未跑
// 状态存 `记录/巡检/<YYYY-MM-DD>.json`。单子定义在 `工具/巡检单.json`（唯一真源）。
// 单子指纹存 `记录/巡检/单子指纹.json`：项数/项名一变就报 diff——少项、改名必须 --确认改单 才继续，
// 防的就是 11-25 那次「悄悄把发票巡检项删成『留档不跑』」，删了没人报。
// 只用 Node 内置模块。`--查` 只读：只查进程/文件/outbox，不写别家项目（唯一写入的是本仓的指纹文件）。
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");

const 家 = path.join(__dirname, "..");
// 测试要在临时目录里跑同一套逻辑，所以两个路径留环境变量口子（正常跑不设）。
const 单子路径 = process.env.XUNJIAN_MAP || path.join(__dirname, "巡检单.json");
const 记录目录 = process.env.XUNJIAN_RECORDS || path.join(家, "记录", "巡检");
const 指纹路径 = path.join(记录目录, "单子指纹.json");
const outbox路径 = process.env.XUNJIAN_OUTBOX || path.join(家, "工具", "企微", "收件箱", "outbox.jsonl");

function 本地日(d = new Date()) {
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function 相对(p) {
  const r = path.relative(家, p);
  return r && !r.startsWith("..") ? r.replace(/\\/g, "/") : p.replace(/\\/g, "/");
}

function 读单子() {
  return JSON.parse(fs.readFileSync(单子路径, "utf8"));
}

function 状态路径(日) {
  return path.join(记录目录, `${日}.json`);
}

function 读状态(日) {
  const p = 状态路径(日);
  if (!fs.existsSync(p)) return { 日, 项: {}, 棒: {} };
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

/** 原子写：先写同目录临时文件再 rename 覆盖，读侧永远读到完整旧份或完整新份，不读到截断半截（V3-8） */
function 原子写文件(路径, 正文) {
  const 临时 = `${路径}.tmp-${process.pid}`;
  fs.writeFileSync(临时, 正文, "utf8");
  fs.renameSync(临时, 路径);
}

function 写状态(s) {
  fs.mkdirSync(记录目录, { recursive: true });
  原子写文件(状态路径(s.日), JSON.stringify(s, null, 2));
}

function 全部项(单子) {
  return 单子.棒.flatMap((b) => b.项.map((x) => ({ ...x, 棒: b.棒, 负责人: b.负责人, 岗: b.岗 })));
}

function 打印(单子, 状态) {
  const 项 = 全部项(单子);
  const 完 = 项.filter((x) => 状态.项[x.编号]?.完).length;
  console.log(`\n巡检单 ${状态.日}　${完}/${项.length} 项已勾\n`);
  for (const b of 单子.棒) {
    const 本棒完 = b.项.every((x) => 状态.项[x.编号]?.完);
    const 标 = 本棒完 ? "✓" : 状态.棒[b.棒]?.交 ? "…" : " ";
    console.log(`${标} 第 ${b.棒} 棒　${b.负责人}（${b.岗}）`);
    for (const x of b.项) {
      const st = 状态.项[x.编号];
      const 勾 = st?.完 ? "☑" : st?.进行中 ? "⏳" : "☐";
      console.log(`   ${勾} ${String(x.编号).padStart(2)} ${x.名}${st?.备注 ? `　— ${st.备注}` : ""}`);
      if (!st?.完) console.log(`        验收：${x.验收}`);
    }
    console.log("");
  }
  const 当前 = 单子.棒.find((b) => !b.项.every((x) => 状态.项[x.编号]?.完));
  if (!当前) {
    console.log("今天全跑完了。别忘了每周一句话小结（没异常不打扰）。");
  } else {
    console.log(`当前该：第 ${当前.棒} 棒 ${当前.负责人}（${当前.岗}）`);
    if (!状态.棒[当前.棒]?.交) console.log(`交接还没发 → node 工具/巡检单.cjs --交 ${当前.棒}`);
  }
  console.log("勾的是嘴上说的；机器认的证据用：node 工具/巡检单.cjs --查\n");
}

function 打勾(状态, 编号, 备注, 退出码) {
  const 日 = 状态.日;
  const 时 = new Date().toTimeString().slice(0, 5);
  状态.项[编号] = { 完: true, 时, ...(备注 ? { 备注 } : {}), ...(退出码 !== undefined ? { 退出码 } : {}) };
  写状态(状态);
  console.log(`☑ ${编号} 已勾（${日} ${时}）${备注 ? `　${备注}` : ""}${退出码 !== undefined ? `　退出码 ${退出码}` : ""}`);
}

function 开跑(状态, 编号, 备注) {
  const 时 = new Date().toTimeString().slice(0, 5);
  状态.项[编号] = { 完: false, 进行中: 时, ...(备注 ? { 备注 } : {}) }; // 完:false 保持状态结构统一（读巡检单/总看板的断言都按这个字段）
  写状态(状态);
  console.log(`⏳ ${编号} 已标进行中（${状态.日} ${时}）${备注 ? `　${备注}` : ""}`);
}

const 交接正文 = {
  2: () => `李沅芷，今天巡检跑完了（8 项全收口），按老板定的串行顺序轮到你接力：请你跑一次发票巡检。

今天跟发票有关的异常数：
（这里填：ERP 未审核几条、天猫待同意几条、其它发票类异常——没数就写「今天没有发票类异常报到我这儿」）

要你做三件：
1）跑一次发票巡检，回我一份回执（跑了什么、几条、结论）。
2）跑完留一扇 TUI 界面给老板亲自验收——入口用发票自动化那个 bat，窗口别自己关。
3）天猫「待同意」照旧不自动点。

规矩不变：平台后台只读、要验证码滑块就停、失败不自动重试、数字只认真实产物。`,
  3: () => `第 3 棒是 06 号骆冰接 22 号（天猫/拼多多/京东/抖音/有赞后台漏处理复查）。
老板原话：这一段他自己派、自己盯，我只留位置——不代发、不替他催。
交棒前只需把「今天巡检＋发票巡检」的结果各一句备好，他问就答。`,
};

function 交棒(状态, 棒) {
  const 正 = 交接正文[棒];
  if (!正) {
    console.log(`第 ${棒} 棒没有交接模板（只有 2、3 有）。`);
    return;
  }
  状态.棒[棒] = { 交: true, 时: new Date().toTimeString().slice(0, 5) };
  写状态(状态);
  console.log(`\n── 第 ${棒} 棒交接（已记账；正文自己过一遍再发，工具不代发）──\n`);
  console.log(正());
  console.log("");
}

// ───────────────────────── 机器核验（--查） ─────────────────────────

/** 占位填充：{日期}=YYYYMMDD（文件名常用）、{日期-}=YYYY-MM-DD（正文/时间戳常用） */
function 展开占位(s, 日) {
  return String(s)
    .replace(/\{日期-\}/g, 日)
    .replace(/\{日期\}/g, String(日).replace(/-/g, ""));
}

/** 路径模板 → 实际命中的文件/目录（支持 * 通配；目录存在也算命中） */
function 找文件们(模板, 日, 根 = 家) {
  const 原始 = path.isAbsolute(模板) ? 模板 : path.join(根, 模板);
  const 展开 = 展开占位(原始, 日);
  const 目录 = path.dirname(展开);
  const 名 = path.basename(展开);
  if (!名.includes("*")) return fs.existsSync(展开) ? [展开] : [];
  if (!fs.existsSync(目录)) return [];
  const 正则 = new RegExp(
    "^" + 名.split("*").map((x) => x.replace(/[.+^${}()|[\]\\]/g, "\\$&")).join(".*") + "$"
  );
  return fs
    .readdirSync(目录)
    .filter((f) => 正则.test(f))
    .sort()
    .map((f) => path.join(目录, f));
}

/** 证据行要能一眼看完：绝对路径太长就把前几段折成 `…`，留下能认出来的尾巴 */
function 缩写(p) {
  const s = String(p).replace(/\\/g, "/");
  if (s.length <= 84) return s;
  return `…/${s.split("/").slice(-3).join("/")}`;
}

/** 命中多份时报最新那份（按修改时间），别拿一份旧的顶账 */
function 取最新(文件们) {
  const 时 = (f) => {
    try {
      return fs.statSync(f).mtimeMs;
    } catch {
      return 0;
    }
  };
  return [...文件们].sort((a, b) => 时(b) - 时(a));
}

/** 只读文件头（防大文件把内存吃光：latest_download_result.json 这种小，留档 jsonl 可能不小） */
function 读头(文件, 上限 = 256 * 1024) {
  const fd = fs.openSync(文件, "r");
  try {
    const 大小 = Math.min(上限, fs.fstatSync(fd).size);
    const buf = Buffer.alloc(大小);
    fs.readSync(fd, buf, 0, 大小, 0);
    return buf.toString("utf8");
  } finally {
    fs.closeSync(fd);
  }
}

/** Windows 命令行跟模型口述里的斜杠方向常常相反，比之前统一：`\`→`/`、转小写 */
function 规整(s) {
  return String(s).replace(/\\/g, "/").toLowerCase();
}

/**
 * 列进程（只读）。为什么要剔噪音：
 *  · 我自己的子代理窗口，命令行里带着任务书原文——任务书里就写着 `startControlCenter.js` 这种串，
 *    不剔掉就会把「派活的人」当成「真起的窗口」，2026-12-01 实测踩过；
 *  · powershell/cmd/bash 这些壳的命令行里也会带被查的串；
 *  · wmic 在这台机器上已经没了，只能用 Get-CimInstance。
 */
function 列进程() {
  const 脚本 = [
    "[Console]::OutputEncoding=[Text.Encoding]::UTF8",
    "Get-CimInstance Win32_Process | ForEach-Object { $cl=''; try { $cl=[string]$_.CommandLine } catch {}; if($cl){ [string]$_.ProcessId + [char]9 + [string]$_.Name + [char]9 + $cl } }",
  ].join("; ");
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", 脚本], {
    encoding: "utf8",
    timeout: 90000,
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  });
  if (r.error) throw new Error(`进程查询失败：${r.error.message}`);
  if (r.status !== 0) throw new Error(`进程查询失败：powershell 退出码 ${r.status}`);
  return String(r.stdout || "")
    .split(/\r?\n/)
    .map((行) => 行.split("\t"))
    .filter((列) => 列.length >= 3 && /^\d+$/.test(列[0].trim()))
    .map((列) => ({ pid: Number(列[0].trim()), 名: 列[1].trim(), 命令: 列.slice(2).join("\t") }))
    .filter((p) => {
      if (p.pid === process.pid) return false;
      if (/^(bash|sh|zsh|cmd|powershell|pwsh|conhost|wmiprvse)\.exe$/i.test(p.名)) return false;
      if (/pi-coding-agent/i.test(p.命令)) return false;
      return true;
    });
}

function 找进程(特征们, 进程们) {
  return 特征们.map((特征) => {
    const 要 = 规整(特征);
    return { 特征, 命中: 进程们.filter((p) => 规整(p.命令).includes(要)) };
  });
}

/**
 * outbox 里今天发往指定群的记录。
 * `at` 是 UTC ISO（本地 09:57 存成 00:57Z），所以必须转成本地日期再比，别直接切字符串。
 * `成功:false` 的不算发出去（发失败还当已提醒，就是骗自己）。
 */
function 数群发(日, 群名们, 文件 = outbox路径) {
  const 记 = new Map(群名们.map((n) => [n, []]));
  if (!fs.existsSync(文件)) return 记;
  for (const 行 of fs.readFileSync(文件, "utf8").split(/\r?\n/)) {
    if (!行.trim()) continue;
    let o;
    try {
      o = JSON.parse(行);
    } catch {
      continue;
    }
    if (!o || !o.at || o.成功 === false) continue;
    const d = new Date(o.at);
    if (Number.isNaN(d.getTime()) || 本地日(d) !== 日) continue;
    const 名 = String(o.目标名 || "");
    if (记.has(名)) 记.get(名).push(d.toTimeString().slice(0, 5));
  }
  return 记;
}

/**
 * 核一项：有产物就真核，没产物就只能算「口供」。
 * 返回 { 态: "✔"|"○"|"☐", 证据, 靠人核? }
 */
function 核项(项, 上下文) {
  const 产物 = 项.产物;
  const 记 = 上下文.状态?.项?.[项.编号];
  const 口供 = 记?.完
    ? `★ 打过勾（${记.时 || "?"}${记.备注 ? `：${记.备注}` : ""}）但机器核不到——口供不算证据`
    : "";
  // ✔ 不再追加口供；其余状态把「人说过什么」摊在同一行，方便对照
  const 结果 = (态, 证据) => ({ 态, 证据: 态 === "✔" ? 证据 : 口供 ? `${证据}　${口供}` : 证据, 靠人核: 项.靠人核 });

  if (!产物) {
    if (记?.完) return { 态: "○", 证据: `${记.时 || "?"} 打过勾${记.备注 ? `（${记.备注}）` : ""}，没留机器产物`, 靠人核: 项.靠人核 };
    return { 态: "☐", 证据: "没打勾，也没留机器产物", 靠人核: 项.靠人核 };
  }

  // 停更（2026-12-04 加）：老板会按月让人「这周别跑」，比如 9号 做绩效考核停一周。
  // 这种天以前被标成 ☐「未跑」，看板跟人解释半天。真源只认一处：
  // D:/桌面/木婉清/客服工作巡检/tui/检测.js 的 九号停更原因()——本工具不另写一份日期。
  if (产物.停更真源) {
    const 原因 = 取停更原因(产物.停更真源, 上下文.日);
    if (原因 === null) return 结果("☐", `停更真源「${产物.停更真源}」读不到，不能当成已跑`);
    if (原因) return 结果("✔", `按计划停更：${原因}（真源 ${产物.停更真源}）`);
  }

  if (产物.进程) {
    const 特征们 = Array.isArray(产物.进程) ? 产物.进程 : [产物.进程];
    const 进程们 = 上下文.取进程();
    // 查询失败不能写成「没在跑」——那会把工具自己坏了当成巡检漏了
    if (上下文.进程错误) return 结果("☐", `${上下文.进程错误}（进程类项一律算 ☐）`);
    const 结果们 = 找进程(特征们, 进程们);
    const 全中 = 结果们.every((x) => x.命中.length > 0);
    const 证据 = 结果们
      .map((x) =>
        x.命中.length
          ? `${x.特征} ✓（pid ${x.命中.slice(0, 3).map((p) => p.pid).join("/")}）`
          : `${x.特征} ✗ 没在跑`
      )
      .join("｜");
    return 结果(全中 ? "✔" : "☐", 证据);
  }

  if (产物.文件) {
    const 模板们 = Array.isArray(产物.文件) ? 产物.文件 : [产物.文件];
    const 报告 = [];
    let 成 = false;
    let 命中文件 = "";
    for (const 模板 of 模板们) {
      const 展开 = 展开占位(模板, 上下文.日);
      let 命中;
      try {
        命中 = 找文件们(模板, 上下文.日);
      } catch (e) {
        报告.push(`${展开} 读不到（${e.message}）`);
        continue;
      }
      if (!命中.length) {
        报告.push(`${缩写(展开)} 不存在`);
        continue;
      }
      命中 = 取最新(命中);
      if (产物.含) {
        const 要 = 展开占位(产物.含, 上下文.日);
        const 中 = 命中.filter((p) => {
          try {
            return 读头(p).includes(要);
          } catch {
            return false;
          }
        });
        if (!中.length) {
          报告.push(`${缩写(命中[0])} 存在但没含「${要}」（不是今天这份）`);
          continue;
        }
        成 = true;
        命中文件 = 中[0];
        报告.push(`${缩写(中[0])} 存在且含「${要}」`);
      } else {
        成 = true;
        命中文件 = 命中[0];
        报告.push(`${缩写(命中[0])} 存在${命中.length > 1 ? `（今天 ${命中.length} 份，这是最新）` : ""}`);
      }
      if (成) break;
    }
    // 数量显示（2026-12-11 老板令 #957：补差表不发消息，只在总览标数量）：产物写了「数量字段」
    //   就从命中证据 json 读该数字拼进证据行——核验缓存的逐项证据会原样进总看板该项备注，
    //   总看板进度格本就读同一份结果 json 的待处理数（同一真源，不另造第二数据源）。
    //   字段名去掉尾字「数」作显示名（待处理数 → 「待处理 N 条」）；读不到只如实写、不改核验成败
    //   （成败仍只看文件在不在，数量只是把数标出来给人看）。
    if (成 && 产物.数量字段 && 命中文件) {
      const 显示名 = String(产物.数量字段).replace(/数$/, "");
      try {
        const j = JSON.parse(fs.readFileSync(命中文件, "utf8"));
        const n = Number(j[产物.数量字段]);
        报告.push(Number.isFinite(n) ? `${显示名} ${n} 条` : `${产物.数量字段}读不到`);
      } catch {
        报告.push(`${产物.数量字段}读不到（证据读不了）`);
      }
    }
    return 结果(成 ? "✔" : "☐", 报告.join("；"));
  }

  if (产物.退出码) {
    if (记?.退出码 === undefined) {
      return 结果("☐", `今天没记退出码；先跑 \`${产物.退出码}\`，再 --勾 ${项.编号} --退出码 <码>`);
    }
    if (Number(记.退出码) !== 0) return 结果("☐", `记录退出码 ${记.退出码}（非 0）——\`${产物.退出码}\``);
    return 结果("✔", `记录退出码 0（${记.时 || "?"}）——\`${产物.退出码}\``);
  }

  if (产物.群发) {
    const 群名们 = Array.isArray(产物.群发) ? 产物.群发 : [产物.群发];
    let 数;
    try {
      数 = 数群发(上下文.日, 群名们);
    } catch (e) {
      return 结果("☐", `读 outbox 失败：${e.message}`);
    }
    const 总 = [...数.values()].reduce((a, x) => a + x.length, 0);
    const 证据 = 群名们.map((n) => `${n} ${数.get(n).length} 条`).join("／");
    if (!总) return 结果("☐", `${证据}　今天没在群里艾特过客服`);
    const 发过 = 群名们.filter((n) => 数.get(n).length).map((n) => `${n} ${数.get(n)[0]}`).join("／");
    return 结果("✔", `${证据}（发过：${发过}）`);
  }

  return 结果("☐", `产物写法不认识：${JSON.stringify(产物)}（只认 进程/文件/退出码/群发/停更真源）`);
}

/** 读停更真源；返回 原因串（停更）/ ""（没停）/ null（读不到，不许当没停） */
function 取停更原因(名, 日) {
  const 表 = {
    九号: path.join("D:/桌面/木婉清/客服工作巡检/tui/检测.js"),
  };
  const p = 表[名];
  if (!p || !fs.existsSync(p)) return null;
  try {
    const m = require(p);
    if (typeof m.九号停更原因 !== "function") return null;
    return String(m.九号停更原因(日) || "");
  } catch {
    return null;
  }
}

// ───────────────────────── 改单子防呆 ─────────────────────────

/** 单子的项清单（带产物/靠人核原样，供核验与测试用）：主项 + 单外项（任何一个改名/消失都要被看见） */
function 项清单(单子) {
  return [
    ...全部项(单子).map((x) => ({ ...x, 位置: `第 ${x.棒} 棒` })),
    ...(单子.单外项 || []).map((x) => ({ ...x, 位置: "单外" })),
  ];
}

function 算指纹(项们) {
  const 规整 = [...项们]
    .sort((a, b) => Number(a.编号) - Number(b.编号))
    .map((x) => `${x.编号}|${x.名}`)
    .join("\n");
  return {
    指纹: crypto.createHash("sha256").update(规整).digest("hex").slice(0, 16),
    项数: 项们.length,
    项: 项们.map(({ 编号, 名, 位置 }) => ({ 编号, 名, 位置 })),
  };
}

function 读指纹() {
  if (!fs.existsSync(指纹路径)) return null;
  try {
    return JSON.parse(fs.readFileSync(指纹路径, "utf8"));
  } catch {
    return null;
  }
}

function 写指纹(图) {
  fs.mkdirSync(记录目录, { recursive: true });
  原子写文件(
    指纹路径,
    JSON.stringify({ ...图, 更新时间: new Date().toISOString() }, null, 2)
  );
}

function 比较指纹(旧图, 新图) {
  const 旧项 = 旧图.项 || [];
  const 旧表 = new Map(旧项.map((x) => [x.编号, x]));
  const 新表 = new Map(新图.项.map((x) => [x.编号, x]));
  return {
    项数前: 旧图.项数 ?? 旧项.length,
    项数后: 新图.项数,
    少: 旧项.filter((x) => !新表.has(x.编号)),
    新: 新图.项.filter((x) => !旧表.has(x.编号)),
    改: 新图.项
      .filter((x) => 旧表.has(x.编号) && 旧表.get(x.编号).名 !== x.名)
      .map((x) => ({ 编号: x.编号, 前: 旧表.get(x.编号).名, 后: x.名 })),
  };
}

function 打印改单(差) {
  const 句 = 差.项数前 === 差.项数后 ? `项数还是 ${差.项数后} 项，但项名/项号变了` : `上次 ${差.项数前} 项 → 现在 ${差.项数后} 项`;
  console.log(`\n⚠ 单子变了：${句}`);
  const 名 = (x) => `${String(x.编号).padStart(2)}「${x.名}」${x.位置 ? `（${x.位置}）` : ""}`;
  if (差.少.length) console.log(`   少了（${差.少.length}）：${差.少.map(名).join("、")}`);
  if (差.改.length) console.log(`   改名（${差.改.length}）：${差.改.map((x) => `${String(x.编号).padStart(2)}「${x.前}」→「${x.后}」`).join("、")}`);
  if (差.新.length) console.log(`   新增（${差.新.length}）：${差.新.map(名).join("、")}`);
}

// ───────────────────────── 跑起来 ─────────────────────────

const 核验缓存路径 = (日) => path.join(记录目录, `核验-${日}.json`);

/**
 * 把 --查 的三态结果落盘给界面用。
 * 时间是关键：界面必须能判断这份缓存是不是今天的，拿旧缓存顶新数就是骗人。
 * 逐项：每一项的真实机器核验结果（态 + 证据），界面表格每一行读这里，
 *   不再靠另敲 --勾 的旧账（2026-12-07 合并两套进度为单一真源）。
 */
function 写核验缓存(日, 统计, 主项数, 未跑, 进程错误, 逐项) {
  try {
    fs.mkdirSync(记录目录, { recursive: true });
    原子写文件(
      核验缓存路径(日),
      JSON.stringify(
        {
          日期: 日,
          // 存本地时间，别存 toISOString()——那是 UTC，界面上会差 8 小时（13:21 显示成 05:21），
          //   看着像「昨天核的缓存顶今天」。日期也一起存，界面靠它判断是不是今天的。
          时间: new Date().toLocaleString('sv-SE').replace(' ', ' '),
          真核过: 统计["✔"],
          口供: 统计["○"],
          未跑: 统计["☐"],
          主项数,
          未跑名单: 未跑,
          进程错误: 进程错误 || "",
          逐项: 逐项 || {},
        },
        null,
        1,
      )
    );
  } catch {
    // 写不进去不影响核验本身，--查 的结论照旧打屏幕上
  }
}

/** 读缓存；不是今天的、或读不出来，一律返回 null（宁可界面显示「还没核」，也不拿旧数骗人）。 */
function 读核验缓存(日) {
  try {
    const j = JSON.parse(fs.readFileSync(核验缓存路径(日), "utf8"));
    if (!j || j.日期 !== 日) return null;
    return j;
  } catch {
    return null;
  }
}

function 跑查(参数) {
  const 单子 = 读单子();
  const 日 = 本地日();
  const 状态 = 读状态(日);
  const 新图 = 算指纹(项清单(单子));

  console.log(`\n巡检单核验 ${日}　（只读：只查进程/文件/outbox，不动别家项目）`);

  // ① 改单子防呆：少项/改名不确认就不许往下核
  const 旧图 = 读指纹();
  if (!旧图) {
    写指纹(新图);
    console.log(`（首次登记单子指纹：${新图.项数} 项 → ${相对(指纹路径)}）`);
  } else if (旧图.指纹 !== 新图.指纹) {
    const 差 = 比较指纹(旧图, 新图);
    打印改单(差);
    const 硬变 = 差.少.length > 0 || 差.改.length > 0;
    if (参数.includes("--确认改单")) {
      写指纹(新图);
      const 句 = 差.项数前 === 差.项数后 ? `现在 ${差.项数后} 项` : `${差.项数前} 项 → ${差.项数后} 项`;
      console.log(`✔ 已确认改单：${句}，指纹已更新（${相对(指纹路径)}）`);
    } else if (硬变) {
      console.log(`\n少项/改名必须先确认，否则不核验：node 工具/巡检单.cjs --查 --确认改单`);
      process.exitCode = 1;
      return;
    } else {
      写指纹(新图);
      console.log(`ℹ 只有新增项，指纹已更新（少项/改名才要 --确认改单）`);
    }
  }

  // ② 逐项核验
  let 进程们;
  const 上下文 = {
    日,
    状态,
    进程错误: "",
    取进程() {
      if (进程们 === undefined) {
        try {
          进程们 = 列进程();
        } catch (e) {
          进程们 = [];
          上下文.进程错误 = e.message;
        }
      }
      return 进程们;
    },
  };

  const 统计 = { "✔": 0, "○": 0, "☐": 0 };
  const 未跑 = [];
  const 逐项 = {};
  let 主项数 = 0;
  const 打一行 = (项, 计入) => {
    const r = 核项(项, 上下文);
    逐项[String(项.编号)] = { 态: r.态, 证据: r.证据 };
    if (计入) {
      主项数++;
      统计[r.态]++;
      if (r.态 === "☐") 未跑.push(`${项.编号} ${项.名}`);
    }
    console.log(`  ${r.态} ${String(项.编号).padStart(2)} ${项.名}`);
    console.log(`       ${r.证据}`);
    if (r.靠人核) console.log(`       靠人核：${r.靠人核}`);
  };

  for (const b of 单子.棒) {
    console.log(`\n第 ${b.棒} 棒　${b.负责人}（${b.岗}）`);
    for (const x of b.项) 打一行(x, true);
  }
  if ((单子.单外项 || []).length) {
    console.log(`\n单外项（只报状态，不计入合计）`);
    for (const x of 单子.单外项) 打一行(x, false);
  }

  // ②.5 落缓存：界面顶条要读这个，不然每次 render 都得跑一次 PowerShell 查进程（几秒，扛不住）。
  //     2026-12-03 合并两套数字：界面原来数「打勾数」、这里数「机器核到没」，两批项两把尺子，老板看必然打架。
  写核验缓存(日, 统计, 主项数, 未跑, 上下文.进程错误, 逐项);

  // ③ 摘要 + 退出码
  console.log(`\n—— 机器核验：✔ 真核过 ${统计["✔"]}　○ 只有口供 ${统计["○"]}　☐ 未跑 ${统计["☐"]}（主项 ${主项数} 项）`);
  if (未跑.length) console.log(`☐ 未跑：${未跑.join("、")}`);
  if (上下文.进程错误) console.log(`（${上下文.进程错误}）`);
  console.log(`（改单子后要确认：--查 --确认改单；退出码：0 全 ✔／1 单子没确认／2 有 ☐）\n`);
  process.exitCode = 统计["☐"] ? 2 : 0;
}

function main() {
  const 参数 = process.argv.slice(2);
  const 取值 = (名) => {
    const i = 参数.indexOf(名);
    return i >= 0 ? 参数[i + 1] : undefined;
  };

  if (参数.includes("--查")) {
    跑查(参数);
    return;
  }

  const 单子 = 读单子();
  const 日 = 本地日();

  if (参数.includes("--确认改单")) {
    const 新图 = 算指纹(项清单(单子));
    const 旧图 = 读指纹();
    if (旧图 && 旧图.指纹 !== 新图.指纹) 打印改单(比较指纹(旧图, 新图));
    写指纹(新图);
    console.log(`✔ 已确认改单：现在 ${新图.项数} 项，指纹已更新（${相对(指纹路径)}）`);
    return;
  }

  if (参数.includes("--单子")) {
    for (const b of 单子.棒) {
      console.log(`\n第 ${b.棒} 棒　${b.负责人}（${b.岗}）`);
      for (const x of b.项) {
        console.log(`  ${String(x.编号).padStart(2)} ${x.名}　— ${x.验收}`);
        console.log(`       ${产物一句话(x)}`);
      }
    }
    console.log("\n平时盯梢：");
    for (const x of 单子.平时盯梢) console.log(`  · ${x}`);
    console.log("\n红线：");
    for (const x of 单子.红线) console.log(`  · ${x}`);
    console.log("");
    return;
  }

  if (参数.includes("--重置")) {
    const p = 状态路径(日);
    if (fs.existsSync(p)) fs.unlinkSync(p);
    console.log(`已清掉 ${日} 的记录。`);
    return;
  }

  const 状态 = 读状态(日);

  if (参数.includes("--开跑")) {
    const 编号 = Number(取值("--开跑"));
    if (!编号) {
      console.error('用法：--开跑 <编号> [--备注 "…"]');
      process.exit(2);
    }
    开跑(状态, 编号, 取值("--备注"));
    return;
  }

  if (参数.includes("--勾")) {
    const 编号 = Number(取值("--勾"));
    if (!编号) {
      console.error('用法：--勾 <编号> [--备注 "…"] [--退出码 <码>]');
      process.exit(2);
    }
    const 码 = 取值("--退出码");
    打勾(状态, 编号, 取值("--备注"), 码 === undefined ? undefined : Number(码));
    return;
  }

  if (参数.includes("--交")) {
    const 棒 = Number(取值("--交"));
    if (!棒) {
      console.error("用法：--交 <棒号>（2=李沅芷、3=骆冰）");
      process.exit(2);
    }
    交棒(状态, 棒);
    return;
  }

  打印(单子, 状态);
}

/** --单子 里给每项补一句「靠什么核」，让人一眼看出哪几条是机器认的 */
function 产物一句话(项) {
  const p = 项.产物;
  if (!p) return `靠人核：${项.靠人核 || "（没写靠人核，应补）"}`;
  if (p.进程) return `机器核·进程：${[].concat(p.进程).join(" ＋ ")} 都要在跑`;
  if (p.文件) return `机器核·文件：${[].concat(p.文件).join(" 或 ")}${p.含 ? `（内容含 ${p.含}）` : ""}${p.数量字段 ? `（数量字段 ${p.数量字段} 显示在证据行进总览）` : ""}`;
  if (p.退出码) return `机器核·退出码：${p.退出码} 的退出码要等于 0`;
  if (p.群发) return `机器核·群发：今天要发给 ${[].concat(p.群发).join(" / ")} 至少一条`;
  return `产物写法不认识：${JSON.stringify(p)}`;
}

if (require.main === module) main();

module.exports = { 展开占位, 找文件们, 缩写, 读头, 规整, 找进程, 数群发, 核项, 项清单, 算指纹, 比较指纹, 本地日, 读核验缓存, 核验缓存路径, 原子写文件 };
