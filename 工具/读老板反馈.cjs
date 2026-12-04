#!/usr/bin/env node
// 读老板在 TUI 上给我的反馈：备注 / 要我做 / 手工完成标记。
//
// 为什么要有这个工具：
//   黎路遥 2026-12-03 17:1x：「巡检总览的那些备注之类的功能还有标记是否已经完成
//   那些状态你都要能读取到，这些也是我给你的一些反馈信息」
//   之前这些文件一直在落盘，但没人去读 —— 等于老板写了话没人看。
//   现在任何一轮巡检/任何一次开口，先跑这个把他的话捞出来。
//
// 只用：node 工具/读老板反馈.cjs [--天 3] [--json]
//   --天 N   往前看几天（默认 2：今天 + 昨天）
//   --json   机器可读输出（给巡检单核验用）

const fs = require("node:fs");
const path = require("node:path");

// 测试/自检要能指向临时目录，绝不拿真实的老板反馈当试验品
function 记录根() {
  return process.env.XUNJIAN_RECORDS || "D:/桌面/木婉清/记录/巡检";
}
// 2026-12-03：老板不只在总看板写备注，22号 页面上也写（#891 之后）。
//   两处都要读，否则他在 22号 写的话还是白写。
const 其他界面 = [
  {
    名: "22号 后台漏处理",
    目录: "D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/记录/界面备注",
    // 22号 的文件是一条一条平铺存，不分备注/要我做/手工完成三类
    文件: (d) => [`${d}.json`],
    格式: "扁平",
  },
];

function 参数() {
  const a = process.argv.slice(2);
  const 出 = { 天: 2, json: false };
  for (let i = 0; i < a.length; i++) {
    if (a[i] === "--天") 出.天 = Number(a[++i]) || 2;
    else if (a[i] === "--json") 出.json = true;
  }
  return 出;
}

function 日期们(天) {
  const 出 = [];
  const 今 = new Date();
  for (let i = 0; i < 天; i++) {
    const d = new Date(今.getTime() - i * 86400_000);
    出.push(d.toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" }));
  }
  return 出;
}

function 读(文件) {
  try {
    return JSON.parse(fs.readFileSync(文件, "utf8"));
  } catch {
    return null;
  }
}

// 巡检单里第 N 项叫什么（老单只存编号，名字要现查）
function 项名表() {
  const 表 = {};
  try {
    const 单 = require(path.join(__dirname, "巡检单.json"));
    // 结构是 单.棒[]，每个棒.项[] 里才是 {编号, 名, 验收, 产物}
    const 棒们 = 单.棒 || [];
    for (const 棒 of 棒们) {
      for (const x of 棒.项 || []) {
        if (x.编号 != null && x.名) 表[String(x.编号)] = x.名;
      }
    }
    for (const x of 单.单外项 || []) {
      if (x.编号 != null && x.名) 表[String(x.编号)] = x.名;
    }
  } catch {
    /* 没单子就只显示编号 */
  }
  return 表;
}

/**
 * 单据备注（#902(b)）：老板在订单级明细里按「某张单」写的话，存在
 * `记录/巡检/单据备注-YYYY-MM-DD.json`，键是 `项编号|单号`。
 * 这跟按巡检项存的 `备注-*.json` 是两件事，必须分开读；漏读＝老板按单问的问题白写。
 */
function 单据备注条(日期, 名) {
  const 记录目录 = 记录根();
  const 全 = 读(path.join(记录目录, `单据备注-${日期}.json`)) || {};
  const 出 = [];
  for (const [串, v] of Object.entries(全)) {
    if (!v || typeof v !== "object") continue;
    if (v.状态 === "已关") continue; // 已关的不再提醒（历史仍在文件里）
    const 位 = 串.indexOf("|");
    const 编号 = 位 > 0 ? Number(串.slice(0, 位)) : null;
    const 单号 = 位 > 0 ? 串.slice(位 + 1) : 串;
    const 项名 = 编号 != null ? 名[String(编号)] || `第 ${编号} 项` : "未知项";
    出.push({
      日期,
      来源: "总看板·单据备注",
      类型: "备注",
      // 按「项编号+单号」去重只留最后一条（老板反复改同一张单的备注会留多个版本）
      去重键: `单据|${编号}|${单号}`,
      编号,
      单号,
      项: `${项名} · 单号 ${单号}`,
      写于: v.写于 || "",
      状态: v.状态 || "开",
      文本: v.文本 || "",
      对话: Array.isArray(v.对话) ? v.对话 : [],
    });
  }
  return 出;
}

function 收集(天 = 2) {
  const 记录目录 = 记录根();
  const 名 = 项名表();
  const 结果 = [];

  for (const d of 日期们(天)) {
    const 备注 = 读(path.join(记录目录, `备注-${d}.json`)) || {};
    const 完成 = 读(path.join(记录目录, `手工完成-${d}.json`)) || {};
    const 要做 = 读(path.join(记录目录, `要我做-${d}.json`)) || {};

    for (const [编号, v] of Object.entries(备注)) {
      // 状态「已关」的不再提醒，但历史还在文件里
      if (v.状态 === "已关") continue;
      结果.push({
        日期: d,
        类型: "备注",
        编号: Number(编号),
        项: 名[编号] || `第 ${编号} 项`,
        写于: v.写于 || "",
        状态: v.状态 || "开",
        文本: v.文本 || "",
        对话: v.对话 || [],
      });
    }
    结果.push(...单据备注条(d, 名));
    for (const [编号, v] of Object.entries(完成)) {
      结果.push({
        日期: d,
        类型: "人工标完成",
        编号: Number(编号),
        项: 名[编号] || v.说明 || `第 ${编号} 项`,
        写于: v.标于 || "",
        当时实况: v.当时实况 || "",
      });
    }
    for (const [编号, v] of Object.entries(要做)) {
      结果.push({
        日期: d,
        类型: "要我做",
        编号: Number(编号),
        项: 名[编号] || `第 ${编号} 项`,
        写于: v.标于 || v.写于 || "",
        文本: v.文本 || v.说明 || "",
      });
    }
  }

  // 其他界面（22号 等）：扁平格式，一条就是一条
  for (const 界 of 其他界面) {
    for (const d of 日期们(天)) {
      for (const 名 of 界.文件(d)) {
        const 条们 = 读(path.join(界.目录, 名));
        if (!Array.isArray(条们)) continue;
        for (const x of 条们) {
          结果.push({
            日期: d,
            来源: 界.名,
            类型: x.类型 === "备注" ? "备注" : x.类型 || "备注",
            编号: null,
            项: [x.店键, x.订单号].filter(Boolean).join(" · ") || "（未标对象）",
            写于: String(x.时间 || "").slice(11, 16),
            状态: "开",
            文本: x.正文 || "",
            对话: [{ 谁: x.写的人 || "老板", 时: String(x.时间 || "").slice(11, 16), 文本: x.正文 || "" }],
          });
        }
      }
    }
  }

  // 老板在一个单子上反复改字，会留下多条中间版本（17:50/17:51/17:52…）。
  //   按「界面+店键+单号」（单据备注按「项编号+单号」）分组只留最后一条，否则每轮读都是一堆重复噪音。
  //   台账类（总看板按项编号存的）不参与去重——那本来就是一项一条。
  const 分组 = new Map();
  const 去重后 = [];
  for (const x of 结果) {
    if (!x.来源) {
      去重后.push(x);
      continue;
    }
    const 键 = x.去重键 || `${x.来源}|${x.项}`;
    const 旧 = 分组.get(键);
    if (!旧) {
      分组.set(键, x);
      去重后.push(x);
      continue;
    }
    // 同键：时间晚的替换掉，位置不变（顺序按第一次出现）
    const 旧时 = `${旧.日期} ${旧.写于}`;
    const 新时 = `${x.日期} ${x.写于}`;
    if (新时 >= 旧时) {
      去重后[去重后.indexOf(旧)] = x;
      分组.set(键, x);
    }
  }
  结果.length = 0;
  结果.push(...去重后);
  return 结果;
}


/**
 * 读 GitHub 两个仓库里「最近 N 天有更新」的 open issue，取最后一条评论。
 * 为什么要有：2026-12-04 11:42 老板在 #903 评论里追加需求（还配图），这个工具只读
 *   TUI 备注和 22号 备注，报「最近1天没有备注、没有标记」——他的话白写。
 *
 * 难点（必须诚实）：老板和木婉清用同一个 GitHub 账号（gh api user = b34601512），
 *   按作者分不出谁写的。所以只挑「短句（< 400 字）或带图」的最后一条当线索，
 *   标题写「可能是老板的话，请确认」，绝不假装能自动判定。
 */
function 读GitHub(天) {
  const { execFileSync } = require("node:child_process");
  const 仓库们 = [
    { 仓: "b34601512/customer-service-office-tools", 名: "木婉清仓" },
    { 仓: "c34601512-cpu/silicon-company", 名: "硅基公司仓" },
  ];
  const 起 = Date.now() - 天 * 86400000;
  const 出 = [];
  for (const { 仓, 名 } of 仓库们) {
    let 列表;
    try {
      列表 = JSON.parse(
        execFileSync("gh", ["issue", "list", "--repo", 仓, "--state", "open", "--limit", "40", "--json", "number,title,updatedAt,state"], {
          encoding: "utf8",
          timeout: 60000,
          stdio: ["ignore", "pipe", "ignore"],
        }),
      );
    } catch {
      continue; // gh 不可用/没登录：不拦，其它通道照读
    }
    for (const it of 列表) {
      if (new Date(it.updatedAt).getTime() < 起) continue;
      // 老板「更新了 issue」：可能只是改正文/重开，没有新评论 → 单列一条，别漏。
      const 更新 = new Date(it.updatedAt);
      const 今天 = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
      const 更新日 = 更新.toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
      出.push({
        类型: "GitHub有更新（可能改了正文/重开）",
        来源: 名,
        项: `#${it.number} ${it.title}`,
        写于: 更新.toLocaleTimeString("zh-CN", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit" }),
        文本: `最后更新 ${更新日}${
          更新日 === 今天 ? "（今天）" : ""
        }；正文改没改要自己点开看，这条只说明它被碰过`,
        状态: it.state,
      });

      let 评;
      try {
        评 = JSON.parse(
          execFileSync("gh", ["api", `repos/${仓}/issues/${it.number}/comments`, "--jq", ".[-1] // empty"], {
            encoding: "utf8",
            timeout: 60000,
            stdio: ["ignore", "pipe", "ignore"],
          }),
        );
      } catch {
        continue;
      }
      if (!评 || !评.body) continue;
      const 文 = String(评.body);
      // 老板的评论通常是短句或配图；子代理/我的回帖都是长结构化文本，用长度+开头特征排掉。
      const 像回帖 = /^(\s*数据侧|\s*已修|\s*已改|\s*已加|\s*已重跑|\s*##|\s*\*\*|\s*- |\s*\d\.)/.test(文) || /提交 `/.test(文);
      const 像老板 = (文.length < 300 || /<img/i.test(文)) && !像回帖;
      if (!像老板) continue;
      出.push({
        类型: "GitHub评论（可能是老板）",
        来源: 名,
        项: `#${it.number} ${it.title}`,
        写于: new Date(评.created_at).toLocaleTimeString("zh-CN", { timeZone: "Asia/Shanghai", hour: "2-digit", minute: "2-digit" }),
        文本: 文.replace(/\n/g, " ").slice(0, 300),
      });
    }
  }
  return 出;
}

function 主() {
  const { 天, json } = 参数();
  const 结果 = 收集(天);

  const 评论 = 读GitHub(天);

  if (json) {
    console.log(JSON.stringify({ 查了: 日期们(天), 条数: 结果.length, 项: 结果.concat(评论) }, null, 2));
    return;
  }

  if (结果.length === 0 && 评论.length === 0) {
    console.log(`老板反馈：最近 ${天} 天没有备注、没有标记、GitHub 也没有新评论（${日期们(天).join(" / ")}）`);
    return;
  }

  const 总条 = 结果.length + 评论.length;
  console.log(
    结果.length === 0
      ? `老板反馈：最近 ${天} 天没有备注/标记，GitHub 那边有 ${评论.length} 条动静（见下）\n`
      : `老板反馈：最近 ${天} 天共 ${总条} 条（备注/标记 ${结果.length}、GitHub ${评论.length}）\n`,
  );
  let 上日期 = "";
  for (const x of 结果) {
    if (x.日期 !== 上日期) {
      console.log(`── ${x.日期} ──`);
      上日期 = x.日期;
    }
    const 头 = x.来源 ? `[${x.来源}·${x.类型}]` : `[${x.类型}]`;
    const 位置 = x.编号 ? `第${x.编号}项 ${x.项}` : x.项;
    if (x.类型 === "备注" || x.类型 === "要我做") {
      console.log(`  ${头} ${位置}　${x.写于}${x.状态 && x.编号 ? "　" + x.状态 : ""}`);
      // 对话可能有好几条，全列出来（老板说的话一个字不许改）
      for (const t of x.对话.length ? x.对话 : [{ 谁: "老板", 时: x.写于, 文本: x.文本 }]) {
        const 文 = String(t.文本 || "").split("\n").join("\n           ");
        console.log(`       ${t.谁} ${t.时}：${文}`);
      }
    } else if (x.类型 === "人工标完成" || x.类型 === "处理完了") {
      console.log(`  ${头} ${位置}　${x.写于}`);
      if (x.当时实况) console.log(`       当时：${x.当时实况.slice(0, 90)}`);
    } else {
      console.log(`  ${头} ${位置}　${x.写于}`);
      if (x.文本) console.log(`       ${x.文本}`);
    }
  }

  if (评论.length) {
    const 评数 = 评论.filter((c) => !String(c.类型).includes("有更新")).length;
    console.log(
      `\n── GitHub 最近 ${天} 天动静（评论 ${评数} 条 / issue 被更新 ${评论.length - 评数} 条）──`,
    );
    for (const c of 评论) {
      console.log(`  [${c.来源}] ${c.项}　${c.写于}`);
      console.log(`       ${c.文本}`);
    }
  }
}

/**
 * --自检：在临时目录造一份备注 + 一条单据备注（含已关），验收集器能读到、能按单去重。
 * 不碰真实记录：全程 XUNJIAN_RECORDS 指向临时目录。
 */
function 自检() {
  const fs = require("node:fs");
  const os = require("node:os");
  const 日 = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
  const 根 = fs.mkdtempSync(path.join(os.tmpdir(), "读老板反馈-自检-"));
  const 旧 = process.env.XUNJIAN_RECORDS;
  process.env.XUNJIAN_RECORDS = 根;
  try {
    fs.writeFileSync(
      path.join(根, `备注-${日}.json`),
      JSON.stringify({ 3: { 状态: "开", 写于: "10:00", 文本: "项备注", 对话: [] } }),
      "utf8",
    );
    fs.writeFileSync(
      path.join(根, `单据备注-${日}.json`),
      JSON.stringify({
        "6|SELFTEST001": { 状态: "开", 写于: "10:01", 文本: "单据自检", 对话: [{ 谁: "老板", 时: "10:01", 文本: "单据自检" }] },
        "6|SELFTEST002": { 状态: "已关", 写于: "10:02", 文本: "已关不该出现", 对话: [] },
      }),
      "utf8",
    );
    const 得 = 收集(1);
    const 项備注 = 得.filter((x) => x.类型 === "备注" && !x.来源 && x.文本 === "项备注");
    const 单据 = 得.filter((x) => x.来源 === "总看板·单据备注");
    if (!项備注.length) throw new Error("项备注没读到");
    if (单据.length !== 1) throw new Error(`单据备注应该只剩 1 条（已关的跳过），实际 ${单据.length}`);
    if (单据[0].编号 !== 6 || 单据[0].单号 !== "SELFTEST001") throw new Error(`单据备注编号/单号不对：${单据[0].编号}/${单据[0].单号}`);
    if (!String(单据[0].项).includes("单号 SELFTEST001")) throw new Error("单据备注没有把单号带出来");
    if (!String(单据[0].编码 || 单据[0].去重键).includes("6|SELFTEST001")) throw new Error("单据备注去重键不对");
    console.log(`自检通过：${得.length} 条（项备注 1、单据备注 1、已关跳过）`);
  } finally {
    if (旧 === undefined) delete process.env.XUNJIAN_RECORDS;
    else process.env.XUNJIAN_RECORDS = 旧;
    try {
      fs.rmSync(根, { recursive: true, force: true });
    } catch {}
  }
}

if (require.main === module) {
  if (process.argv.includes("--自检")) 自检();
  else 主();
}

module.exports = { 收集, 日期们, 项名表, 单据备注条, 自检, 记录根 };
