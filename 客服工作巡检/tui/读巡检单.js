// 客服工作巡检·总看板数据层（只读本机文件，不联网、不跑巡检、不发消息）
//
// 真源：
//   清单定义  D:/桌面/木婉清/工具/巡检单.json         （谁负责、哪几项、验收怎么写）
//   今日状态  D:/桌面/木婉清/记录/巡检/<日期>.json    （每项 完/时/备注，由 巡检单.cjs --勾 写入）
//
// 这个文件只做「读 + 归拢」，一个字都不写。跑巡检、打勾、发消息都在各自工具里。
const fs = require("node:fs");
const path = require("node:path");

const 木婉清 = "D:/桌面/木婉清";
const 清单路径 = path.join(木婉清, "工具", "巡检单.json");
const 记录目录 = path.join(木婉清, "记录", "巡检");

function 读JSON(p, 兜底 = null) {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return 兜底;
  }
}

function 今天() {
  const d = new Date();
  const 补 = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${补(d.getMonth() + 1)}-${补(d.getDate())}`;
}

function 读清单() {
  return 读JSON(清单路径, { 棒: [] });
}

function 读状态(日期 = 今天()) {
  const p = path.join(记录目录, `${日期}.json`);
  const j = 读JSON(p, null);
  return { 日期, 文件: fs.existsSync(p) ? p : null, 项: (j && j.项) || {} };
}

function 截短(文本, 长 = 40) {
  const s = String(文本 ?? "").replace(/\s+/g, " ").trim();
  return s.length > 长 ? s.slice(0, 长 - 1) + "…" : s;
}

/**
 * 归拢成一屏：模块（按负责人分块）→ 项（勾没勾、几点勾的、备注一句话）
 * 统计口径：完成数 / 总数；未跑 = 今天还没勾的；"不适用"由备注里写清（例如月初不出报表）。
 */
function 读总览(日期 = 今天()) {
  const 清单 = 读清单();
  const 状态 = 读状态(日期);
  const 模块 = [];
  const 明细 = [];
  let 总 = 0;
  let 完成 = 0;

  for (const 棒 of 清单.棒 || []) {
    const 块 = { 负责人: 棒.负责人, 岗: 棒.岗, 项行: [], 完成: 0, 总数: 0 };
    for (const 项 of 棒.项 || []) {
      // 首页只给老板看「项目」；自查类（遗留浏览器/发信回读/查自证/共享登录态）是他不用看的内部动作
      if (项.首页 === false) continue;
      const 号 = String(项.编号);
      const 态 = 状态.项[号] || {};
      const 完 = 态.完 === true;
      块.总数 += 1;
      总 += 1;
      if (完) {
        块.完成 += 1;
        完成 += 1;
      }
      const 行 = {
        编号: 项.编号,
        名: 项.名,
        验收: 项.验收 || "",
        负责: 棒.负责人,
        岗: 棒.岗,
        完,
        时: 态.时 || "",
        备注: 态.备注 || "",
        备注短: 截短(态.备注 || "", 60),
      };
      块.项行.push(行);
      明细.push(行);
    }
    模块.push(块);
  }

  return {
    日期,
    状态文件: 状态.文件,
    模块,
    明细,
    统计: {
      总,
      完成,
      未跑: 总 - 完成,
      完成率: 总 ? Math.round((完成 / 总) * 100) : 0,
    },
  };
}

module.exports = { 读清单, 读状态, 读总览, 今天, 截短, 清单路径, 记录目录 };
