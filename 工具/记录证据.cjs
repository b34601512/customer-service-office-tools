#!/usr/bin/env node
"use strict";
/**
 * 记录巡检证据 —— 让「这一项今天到底干了什么、结果几条」变成可机器核验的事实。
 *
 * 为什么要有这个东西（2026-12-03 黎路遥令「今日巡检全部做完」时查出来的病根）：
 *   巡检单里 6 项（ERP未审核／补差表／改单表／遗留浏览器／发信回读／查自证）跑了，人也打了勾，
 *   但**没有一处固定落盘的产物**——结果只写进「备注」字符串里。
 *   `巡检单.cjs --查` 认的是机器产物，认不到就只能判「○ 只有口供」。
 *   更糟的是各处临时文件名（.state/tmp/售后待办-全表-20261203.json 之类）只有当天有，
 *   配成判据明天就是一条永远红的假闸——那才是骗自己。
 *
 * 所以：每项跑完，用这个工具往固定路径写一条结构化证据：
 *   D:/桌面/木婉清/记录/巡检/证据/<日期>/<编号>-<名字>.json
 * 判据只需要认这个路径（带 {日期-} 占位），每天的产物形态一致。
 *
 * 用法：
 *   node 工具/记录证据.cjs --项 3 --结果 "1 条" --明细 "京东3700476004836637 ¥306 维修费单" --去向 "已售后群@李某某"
 *   node 工具/记录证据.cjs --项 4 --结果 "0 条"                       # 0 条也要留证，这正是「0 条也得留痕」那条规矩
 *   node 工具/记录证据.cjs --查                                        # 看今天已经记了哪几项
 *
 * 只写本仓 `记录/巡检/证据/`，不碰别家项目。
 */

const fs = require("node:fs");
const path = require("node:path");

const 家 = path.resolve(__dirname, "..");
const 证据根 = path.join(家, "记录", "巡检", "证据");

function 本地日() {
  const d = new Date();
  const 补 = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${补(d.getMonth() + 1)}-${补(d.getDate())}`;
}

function 当前时刻() {
  const d = new Date();
  const 补 = (n) => String(n).padStart(2, "0");
  return `${补(d.getHours())}:${补(d.getMinutes())}:${补(d.getSeconds())}`;
}

function 读清单() {
  const p = path.join(家, "工具", "巡检单.json");
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

/** 编号 → 项名（名字只用来起文件名，好让人一眼认出来） */
function 项名(编号) {
  try {
    const 单 = 读清单();
    for (const 棒 of 单.棒 || []) {
      for (const 项 of 棒.项 || []) {
        if (String(项.编号) === String(编号)) return 项.名;
      }
    }
    for (const 项 of 单.单外项 || []) {
      if (String(项.编号) === String(编号)) return 项.名;
    }
  } catch {
    /* 读不到清单就只用编号，不影响落盘 */
  }
  return "";
}

function 文件名(编号, 日期) {
  // 名字里有「：」「/」这类字符，做文件名要先清掉
  const 净 = 项名(编号).replace(/[\\/:*?"<>|：\s]+/g, "_").slice(0, 20);
  return `${String(编号).padStart(2, "0")}-${净 || "项"}.json`;
}

function 证据路径(编号, 日期 = 本地日()) {
  return path.join(证据根, 日期, 文件名(编号, 日期));
}

function 记一条({ 编号, 日期 = 本地日(), 结果, 明细, 去向, 证据, 退出码 }) {
  if (!编号) throw new Error("缺 --项 <编号>");
  // 结果必须有：空着等于没记（0 条也要写「0 条」，不能空）
  if (结果 === undefined || String(结果).trim() === "") {
    throw new Error("缺 --结果（例如 --结果 \"0 条\"）；0 条也必须写明，不能留空");
  }
  const p = 证据路径(编号, 日期);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const 记 = {
    编号: Number(编号),
    名: 项名(编号),
    日期,
    时间: 当前时刻(),
    结果: String(结果).trim(),
    明细: 明细 ? String(明细) : "",
    去向: 去向 ? String(去向) : "",
    证据: 证据 ? String(证据) : "",
    退出码: 退出码 === undefined || 退出码 === "" ? null : Number(退出码),
  };
  fs.writeFileSync(p, JSON.stringify(记, null, 1) + "\n", "utf8");
  return { 路径: p, 记 };
}

function 查今日() {
  const 日 = 本地日();
  const 目录 = path.join(证据根, 日);
  if (!fs.existsSync(目录)) return { 日期: 日, 文件们: [] };
  const 文件们 = fs
    .readdirSync(目录)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(目录, f), "utf8"));
      } catch {
        return { 文件: f, 坏: true };
      }
    });
  return { 日期: 日, 文件们 };
}

function main() {
  const 参 = process.argv.slice(2);
  const 取 = (名) => {
    const i = 参.indexOf(名);
    return i >= 0 ? 参[i + 1] : undefined;
  };

  if (参.includes("--查")) {
    const r = 查今日();
    if (!r.文件们.length) {
      console.log(`${r.日期} 还没记任何证据（${证据根}）`);
      return;
    }
    console.log(`${r.日期} 已记 ${r.文件们.length} 项：`);
    for (const x of r.文件们) {
      if (x.坏) {
        console.log(`  ✗ ${x.文件} 读不出来`);
        continue;
      }
      console.log(`  ${String(x.编号).padStart(2)} ${String(x.名 || "").padEnd(14, "　")} ${x.时间}　${x.结果}`);
    }
    return;
  }

  const 编号 = 取("--项");
  if (!编号) {
    console.error(`用法：
  node 工具/记录证据.cjs --项 <编号> --结果 "1 条" [--明细 "…"] [--去向 "…"] [--证据 "…"] [--退出码 0]
  node 工具/记录证据.cjs --查`);
    process.exit(2);
  }

  const { 路径, 记 } = 记一条({
    编号,
    结果: 取("--结果"),
    明细: 取("--明细"),
    去向: 取("--去向"),
    证据: 取("--证据"),
    退出码: 取("--退出码"),
  });
  console.log(`✔ 已记 ${记.编号} ${记.名}　${记.结果}`);
  console.log(`  ${路径}`);
}

if (require.main === module) main();

module.exports = { 记一条, 证据路径, 查今日, 本地日 };
