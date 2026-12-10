// 金山 ERP 未审核读取器（只读）—— issue #932：总看板 3 号明细的数据源从本地
// 霍青桐 ERP 抓取落的 未审核-*.json 改到金山文档《ERP 未审核》
// （https://www.kdocs.cn/l/cmu9WVT7NXtK）。
//
// 怎么读（项目既有金山读取方式，不新造通道）：复用共享库
//   D:/硅基公司/共享/公共库/金山表/读表核心.js 的 创建读表核心
// （22/24/25 号 read-kdocs.js 薄壳用的同一份：匿名无头浏览器打开分享链接，
//   只取单元格值，全程不输入、不保存）。chromium 由调用方注入 playwright-core，
//   本机没有独立安装，就近借已有项目 node_modules 里的 playwright-core
//   （与 工具/ERP验证码.cjs 同一借法）；借不到就直说，不自动换通道。
//
// 写什么：成功读到「有表头」的矩阵后，把订单明细转成与旧 未审核-*.json 同形状的
//   快照（runtime/erp未审核金山/未审核金山-<时间>.json），总看板仍同步读快照渲染
//   （渲染路径绝不同步起浏览器：见 进度.js 开头规矩）。快照里写清
//   数据源/读表通道/金山列映射，页面「数据口径」行原样显示。
//
// 🔴 读不到≠真没有：文档为空、找不到表头 → 抛错且**不写快照**（同 改单表检查
//   「数据行 0 就报错」一条规矩）。有表头但 0 数据行＝真没有未审核单，写 0 条快照。
//
// 漏处理判定（两种模式，金山列有则用列，没有才按现行口径算）：
//   · 文档有「漏处理」列：用文档原值（是/true/1/Y 类＝是，其余＝否），原因用文档「原因」列；
//   · 文档没有「漏处理」列：按现行口径算——电商（抖音|有赞|天猫|拼多多|京东，与
//     03号 检查未审核.cjs 电商平台 白名单同一条，改口径要两边一起改）＋ 支付日期<今天
//     ＋ 行在《ERP 未审核》文档里（＝仍挂未审核）；已知例外照 03号 已知例外.md 排除。
//     原因文案与旧脚本一致：已付款未审核·N天。
//
// 用法：node tui/金山ERP未审核.js           # 在线只读金山并落快照
//       被 重跑子进程 调（总看板 F5/F6/F11、重跑命令表 3 号登记的就是本文件）。
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const 文档链接 = "https://www.kdocs.cn/l/cmu9WVT7NXtK";
const 文档名 = "ERP 未审核";
const 默认子表 = "工作表1";
const 共享读表核心路径 = "D:/硅基公司/共享/公共库/金山表/读表核心.js";
const 已知例外默认路径 =
  "D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/已知例外.md";
// 与 03号 检查未审核.cjs 的 电商平台 同一条正则（口径真源在那边，这里是镜像，改时两边同步）。
const 电商平台 = /抖音|有赞|天猫|拼多多|京东/;

const chromium候选 = [
  "D:/硅基公司/员工/24.金山脚本员·曲非烟/工具/金山脚本/node_modules/playwright-core",
  "D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/node_modules/playwright-core",
];

/** 列名归一：全角转半角、去括号注释、去空格、不分大小写（与 单据备注.规范列名 同一套） */
function 规范列名(名) {
  return String(名 ?? "")
    .normalize("NFKC")
    .replace(/\([^)]*\)/g, "")
    .replace(/\s+/g, "")
    .toLowerCase();
}

// 页面字段 → 金山列名别名（按优先级）。顺序即命中顺序：同一列名只归一个字段，
// 先到先得（如「订单号」归 平台单号，不抢 单号；两个字段都想要列时后者落空）。
const 字段别名 = [
  ["单号", ["单号", "S单号", "ERP单号"]],
  ["平台单号", ["平台单号", "平台订单号", "订单号", "订单编号", "订单ID"]],
  ["平台", ["平台"]],
  ["店铺", ["店铺", "店铺名称", "购买店铺", "店铺名"]],
  ["支付时间", ["支付时间", "付款时间", "支付日期"]],
  ["金额", ["金额", "支付金额", "订单金额"]],
  ["漏处理", ["漏处理"]],
  ["原因", ["原因", "漏处理原因"]],
  ["状态", ["状态", "订单状态"]],
  ["卖家备注", ["卖家备注"]],
  ["买家备注", ["买家备注"]],
  // 2026-12-10 老板两连最终令（v4）：L 列「安排谁去处理了」已砍，不再认列、不进快照行。
  //   迁移兼容：现表首次 v4 真写前仍是 12 列（L 列头/值还在），认列只按上 11 个字段别名扫、
  //   多出的 L 列不归任何字段（天然忽略），计数与无 L 列时完全一致；v4 写后并清掉该列。
];

/** 在表头行里按别名认列，返回 { 字段: 列下标(-1=无) } 与每列认到的字段 */
function 认列头(头行) {
  const 归一们 = (头行 || []).map((x) => 规范列名(x));
  const 映射 = {};
  const 已占 = new Set();
  for (const [字段, 别名们] of 字段别名) {
    let 位 = -1;
    for (const 别名 of 别名们) {
      const i = 归一们.indexOf(规范列名(别名));
      if (i >= 0 && !已占.has(i)) {
        位 = i;
        break;
      }
    }
    映射[字段] = 位;
    if (位 >= 0) 已占.add(位);
  }
  return 映射;
}

/** 找表头：前 20 行内，第一行同时认出「单号类列」和「支付时间或平台或店铺」才算表头 */
function 找表头(矩阵) {
  const 上限 = Math.min(20, 矩阵.length);
  for (let r = 0; r < 上限; r += 1) {
    const 行 = 矩阵[r] || [];
    const 映射 = 认列头(行);
    const 有单号列 = 映射.单号 >= 0 || 映射.平台单号 >= 0;
    const 有业务列 = 映射.支付时间 >= 0 || 映射.平台 >= 0 || 映射.店铺 >= 0;
    if (有单号列 && 有业务列) return { 行: r, 映射, 表头: 行.map((x) => String(x ?? "")) };
  }
  return null;
}

/** 单元格 → 文本（矩阵里可能有富文本对象；数字原样转字符串） */
function 单元格文本(值) {
  if (值 === null || 值 === undefined) return "";
  if (typeof 值 === "object") {
    return String(值.Text || 值.text || 值.RichText || 值.Value2 || "")
      .replace(/\s+/g, " ")
      .trim();
  }
  return String(值).replace(/\s+/g, " ").trim();
}

/**
 * 解析支付时间：字符串 "2026-12-09 09:07" / "2026/12/9"、Excel 序列号都认；
 * 构造后回核年月日（new Date 会把 13 月静默滚年，见 改单表检查 同款防呆）。
 */
function 解析支付时间(值) {
  if (值 === null || 值 === undefined || 值 === "") return null;
  if (typeof 值 === "number" && Number.isFinite(值)) {
    // Excel 序列号：1899-12-30 + N 天。金额列误传数字不会走到这里（只对支付时间列用）。
    if (值 < 20000 || 值 > 90000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(值) * 86400000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const 文 = String(值).trim();
  const m = 文.match(/(\d{4})\s*[\/\-年\.]\s*(\d{1,2})\s*[\/\-月\.]\s*(\d{1,2})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!m) return null;
  const 年 = Number(m[1]);
  const 月 = Number(m[2]);
  const 日 = Number(m[3]);
  const 时 = m[4] === undefined ? 0 : Number(m[4]);
  const 分 = m[5] === undefined ? 0 : Number(m[5]);
  const 秒 = m[6] === undefined ? 0 : Number(m[6]);
  const d = new Date(年, 月 - 1, 日, 时, 分, 秒);
  if (Number.isNaN(d.getTime())) return null;
  if (d.getFullYear() !== 年 || d.getMonth() + 1 !== 月 || d.getDate() !== 日) return null;
  return d;
}

function 格式化支付时间(值, 解析后) {
  if (解析后 && typeof 值 === "number") {
    const p = (n) => String(n).padStart(2, "0");
    return `${解析后.getFullYear()}-${p(解析后.getMonth() + 1)}-${p(解析后.getDate())} ${p(解析后.getHours())}:${p(解析后.getMinutes())}`;
  }
  return 单元格文本(值);
}

/** 文档「漏处理」列的值：是类＝true，其余（否/空/其它词）＝false。不猜表外新词的业务含义。 */
function 是漏处理值(值) {
  const 文 = 单元格文本(值).toLowerCase();
  return 文 === "是" || 文 === "true" || 文 === "1" || 文 === "y" || 文 === "yes";
}

/** 读 03号 已知例外.md（只读；解析法与 检查未审核.cjs 读已知例外 同一套） */
function 读已知例外表(文件路径 = 已知例外默认路径) {
  const 集 = new Map();
  let 文;
  try {
    文 = fs.readFileSync(文件路径, "utf8");
  } catch {
    return 集;
  }
  for (const 行 of 文.split(/\r?\n/)) {
    if (!行.trim().startsWith("|")) continue;
    const 格 = 行.split("|").map((s) => s.trim());
    const 单号 = 格[1] || "";
    if (!/^[0-9]{6,}$/.test(单号)) continue;
    集.set(单号, 格[5] || 格[4] || "业务已说不用审核");
  }
  return 集;
}

const 零点 = (d) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};

/**
 * 金山矩阵 → 快照对象（纯函数，不读文件不联网，单测直接喂矩阵）。
 * 选项：{ 子表名, 读取时间:Date, 今天:Date(默认读取时间当天), 已知例外表:Map }
 * 抛错（不产快照）：矩阵全空 / 找不到表头。
 */
function 分析矩阵(矩阵, 选项 = {}) {
  const 子表名 = 选项.子表名 || 默认子表;
  const 读取时间 = 选项.读取时间 || new Date();
  const 今天0点 = 零点(选项.今天 || 读取时间);
  const 例外表 = 选项.已知例外表 || new Map();
  const 行们源 = Array.isArray(矩阵) ? 矩阵 : [];
  const 非空行数 = 行们源.filter((行) => (行 || []).some((c) => String(c ?? "").trim() !== "")).length;
  if (!非空行数) {
    throw new Error(
      `金山《${文档名}》子表「${子表名}」读到 0 行数据（已用区整体为空）——` +
        `这不是「真没有未审核单」，是没读到订单明细。请先人工打开文档看一眼（${文档链接}），有数据了再重读。`,
    );
  }
  const 头 = 找表头(行们源);
  if (!头) {
    const 首行 = (行们源.find((行) => (行 || []).some((c) => String(c ?? "").trim())) || [])
      .map((c) => 单元格文本(c))
      .filter(Boolean)
      .join(" | ")
      .slice(0, 160);
    throw new Error(
      `金山《${文档名}》子表「${子表名}」没找到表头（前 20 行没有一行同时含单号列和支付时间/平台/店铺列）——` +
        `首个非空行原文：${首行 || "（空）"}。列名对不上时不会猜列位，请先对齐文档表头再重读。`,
    );
  }
  const 列 = 头.映射;
  const 列名按字段 = {};
  for (const [字段] of 字段别名) {
    列名按字段[字段] = 列[字段] >= 0 ? String(头.表头[列[字段]] || "").trim() || null : null;
  }
  const 有文档漏处理列 = 列.漏处理 >= 0;

  const 全部 = [];
  const 今天支付 = [];
  const 无支付时间 = [];
  const 已知例外 = [];
  let 电商行数 = 0;

  for (let r = 头.行 + 1; r < 行们源.length; r += 1) {
    const 原行 = 行们源[r] || [];
    const 取 = (字段) => (列[字段] >= 0 ? 原行[列[字段]] : "");
    const 文本值 = (字段) => 单元格文本(取(字段));
    // 全空行跳过（已认列之外有字的杂行不算订单行：以单号类/平台/店铺为空且其余认列全空为准）
    const 认列们 = 字段别名.map(([f]) => f);
    if (认列们.every((f) => !文本值(f))) continue;

    const 支付原值 = 取("支付时间");
    const 支付日期 = 解析支付时间(支付原值);
    const 是电商 = 电商平台.test(文本值("平台"));
    if (是电商) 电商行数 += 1;

    const 行 = {
      单号: 文本值("单号"),
      平台: 文本值("平台"),
      店铺: 文本值("店铺"),
      支付时间: 格式化支付时间(支付原值, 支付日期),
      金额: 文本值("金额"),
      状态: 文本值("状态"),
      平台单号: 文本值("平台单号"),
      卖家备注: 文本值("卖家备注"),
      买家备注: 文本值("买家备注"),
    };

    let 漏 = false;
    let 原因 = "";
    if (有文档漏处理列) {
      漏 = 是漏处理值(取("漏处理"));
      原因 = 文本值("原因");
    } else if (是电商 && 支付日期 && 支付日期.getTime() < 今天0点.getTime()) {
      const 例外说法 =
        例外表.get(行.单号) || 例外表.get(行.平台单号) || "";
      if (例外说法) {
        已知例外.push({ 单号: 行.单号, 平台单号: 行.平台单号, 说法: 例外说法 });
      } else {
        漏 = true;
        const 天数 = Math.max(
          0,
          Math.floor((今天0点.getTime() - 零点(支付日期).getTime()) / 86400000),
        );
        原因 = `已付款未审核·${天数}天`;
      }
    }

    if (是电商 && 支付日期 && 支付日期.getTime() >= 今天0点.getTime()) {
      今天支付.push({
        单号: 行.单号,
        平台: 行.平台,
        店铺: 行.店铺,
        支付时间: 行.支付时间,
        金额: 行.金额,
      });
    }
    if (是电商 && !支付日期) {
      无支付时间.push({
        单号: 行.单号,
        平台: 行.平台,
        店铺: 行.店铺,
        金额: 行.金额,
        状态: 行.状态,
      });
    }

    const 镜像 = { ...行, 漏处理: 漏 };
    if (漏) 镜像.原因 = 原因;
    else if (有文档漏处理列 && 列名按字段.原因) 镜像.原因 = 原因;
    全部.push(镜像);
  }

  // 待处理（镜像行去掉判定键，与旧 未审核-*.json 的 待处理 形状一致）
  const 待处理 = 全部
    .filter((行) => 行.漏处理 === true)
    .map((行) => {
      const { 漏处理: _漏, 原因: _因, ...rest } = 行;
      return rest;
    });

  return {
    检查时间: 读取时间.toLocaleString("zh-CN", { hour12: false }),
    表: `《${文档名}》子表「${子表名}」`,
    读表通道: "金山文档只读（共享读表核心）",
    数据源: { 文档名, 子表名, 链接: 文档链接 },
    列表总数: 全部.length,
    电商行数,
    非电商行数: 全部.length - 电商行数,
    待处理,
    全部未审核: 全部,
    已知例外,
    今天支付,
    无支付时间,
    统计: { 抓到: 全部.length, 待处理: 待处理.length, 漏处理: 全部.filter((x) => x.漏处理).length },
    金山读取: {
      读取时间: 读取时间.toISOString(),
      子表名,
      矩阵总行数: 行们源.length,
      表头行: 头.行 + 1,
      数据行数: 全部.length,
      列映射: 列名按字段,
      漏处理判定: 有文档漏处理列
        ? "金山列「漏处理」原文（是类＝是）"
        : "本机按口径计算（电商＋支付日期<今天＋在文档中=仍挂未审核；已知例外照03号已知例外.md）",
    },
  };
}

function 找Chromium() {
  for (const 候选 of chromium候选) {
    if (fs.existsSync(path.join(候选, "package.json"))) {
      const { chromium } = require(候选);
      if (chromium) return chromium;
    }
  }
  throw new Error(
    `借不到 playwright-core（找过：${chromium候选.join("；")}）——本机还没给总看板装浏览器驱动，请先确认 24/22 号项目的 node_modules 还在。`,
  );
}

/** 在线只读金山文档：列工作表 → 读第一张（或指定）子表全表。返回 {矩阵, 子表名, 工作表们} */
async function 读取金山矩阵(选项 = {}) {
  const { 创建读表核心 } = require(共享读表核心路径);
  const chromium = 选项.chromium || 找Chromium();
  const 读表 = 创建读表核心({ chromium });
  const 工作表们 = await 读表.listSheets(文档链接);
  if (!工作表们.length) throw new Error(`金山《${文档名}》列不出工作表（分享链接打不开或文档已删）`);
  const 子表名 = 工作表们.includes(选项.子表名 || 默认子表) ? 选项.子表名 || 默认子表 : 工作表们[0];
  const 结果 = await 读表.readSheet(文档链接, 子表名, { 全表: true });
  if (结果.error) throw new Error(`金山《${文档名}》子表「${子表名}」读取失败：${结果.error}`);
  const 矩阵 = (结果.matrix || []).map((行) => (Array.isArray(行) ? 行.map(单元格文本) : []));
  return { 矩阵, 子表名, 工作表们, 规模: { rowCount: 结果.rowCount, totalRowCount: 结果.totalRowCount, truncated: Boolean(resultTruncated(结果)) } };
}

function resultTruncated(结果) {
  return 结果 && 结果.truncated;
}

function 时间戳(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** 读金山 → 分析 → 落快照。成功返回 {快照, 文件, 路径}；读不到/无表头抛错且不写文件。 */
async function 读取并落快照(选项 = {}) {
  const 读取时间 = 选项.读取时间 || new Date();
  const { 矩阵, 子表名 } = await 读取金山矩阵(选项);
  const 快照 = 分析矩阵(矩阵, {
    子表名,
    读取时间,
    今天: 读取时间,
    已知例外表: 选项.已知例外表 || 读已知例外表(),
  });
  const 目录 = 选项.输出目录 || path.join(__dirname, "..", "runtime", "erp未审核金山");
  fs.mkdirSync(目录, { recursive: true });
  const 文件 = `未审核金山-${时间戳(读取时间)}.json`;
  const 路径终 = path.join(目录, 文件);
  fs.writeFileSync(路径终, JSON.stringify(快照, null, 2) + "\n", "utf8");
  return { 快照, 文件, 路径: 路径终, 子表名 };
}

module.exports = {
  文档链接,
  文档名,
  默认子表,
  电商平台,
  规范列名,
  认列头,
  找表头,
  单元格文本,
  解析支付时间,
  是漏处理值,
  读已知例外表,
  分析矩阵,
  读取金山矩阵,
  读取并落快照,
  时间戳,
};

if (require.main === module) {
  读取并落快照()
    .then(({ 快照, 文件, 路径: 路径终 }) => {
      const 映 = 快照.金山读取.列映射;
      console.log(
        `【ERP 未审核·金山读取】${快照.检查时间}｜金山矩阵 ${快照.金山读取.矩阵总行数} 行（表头第${快照.金山读取.表头行}行）｜订单明细 ${快照.列表总数} 行（电商 ${快照.电商行数}、非电商 ${快照.非电商行数}）｜漏处理 ${快照.统计.漏处理} 条（今天支付 ${快照.今天支付.length}、已知例外 ${快照.已知例外.length}）`,
      );
      console.log(
        `金山列→页面列映射：${Object.entries(映)
          .map(([字段, 列名]) => `${字段}←${列名 || "（无此列）"}`)
          .join("；")}`,
      );
      console.log(`漏处理判定：${快照.金山读取.漏处理判定}`);
      console.log(`[完成] 快照已存 ${路径终}`);
    })
    .catch((错) => {
      console.error(`[失败] ${错 && 错.message ? 错.message : 错}`);
      process.exitCode = 1;
    });
}
