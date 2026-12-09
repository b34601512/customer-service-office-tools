// 巡检项详情：总览页不放明细，但每项点进去要有订单级明细（黎路遥 2026-12-02）
//
// 只做一件事：按项编号去读该项**今天**的 runtime json，把待处理的每一行原样列出来。
// 数据源就是各专项跑批自己落的文件（唯一真源），这里不重算、不猜、不补——文件不在就老实说没有。
const fs = require("node:fs");
const path = require("node:path");
const { 状态色 } = require("./颜色");

const 霍青桐专项 = "D:/硅基公司/员工/03.巡检员·霍青桐/专项";
// 2026-12-07 老板令：天猫退款申诉（仪琳）加进每日巡检总览。
//   产物真源只有一个：项目 复查天猫申诉订单.js 落的 runtime/review/复查报告-tmall-<时间戳>.json（results 数组）。
//   项目里没有「巡检汇总-*.json」这个东西（全项目 grep 0 命中），不造第二份。
const 仪琳专项 = "D:/硅基公司/员工/31.天猫平台退款申诉专员·仪琳/专项/36.天猫平台退款申诉";
const 仪琳复查目录 = path.join(仪琳专项, "runtime/review");

const 来源表 = {
  "3": {
    名: "ERP 未审核",
    目录: path.join(霍青桐专项, "ERP未审核检查/runtime"),
    前缀: /^未审核-\d{8}-\d+\.json$/,
    列表键: "待处理",
    扫了什么: (j, 条) =>
      `读 ${j.列表总数 ?? "?"} 行（电商 ${j.电商行数 ?? "?"}、非电商 ${j.非电商行数 ?? "?"}），待处理 ${条} 条`,
    // #899：布尔列显示「是/空」，别把 true/false 原样丢给老板；颜色由分段逻辑给。
    是列: ["漏处理"],
    列: [
      ["单号", 18],
      ["平台", 8],
      ["店铺", 20],
      ["支付时间", 18],
      ["金额", 8],
      ["平台单号", 22],
      ["漏处理", 8],
      ["原因", 24],
    ],
  },
  "4": {
    名: "补差表",
    目录: path.join(霍青桐专项, "补差表检查/runtime"),
    前缀: /^补差表-\d{8}-\d+\.json$/,
    列表键: "待处理",
    扫了什么: (j, 条) =>
      `扫 ${j.扫描行数 ?? "?"} 行（超 ${j.阈值天数 ?? "?"} 天未付款），待处理 ${条} 条`,
    // 2026-12-07 老板截图：第二段观察单的「超7天」原来空着，看不出是「否」。
    //   这里只多加一个否列，不动 3 号（漏处理 false 仍留空）。
    是列: ["超7天"],
    否列: ["超7天"],
    列: [
      ["行号", 6],
      ["订单号", 22],
      ["店铺", 12],
      ["金额", 8],
      ["已过天数", 8],
      ["超7天", 8],
      ["客户信息", 40],
    ],
  },
  "5": {
    名: "改单表",
    目录: path.join(霍青桐专项, "改单表检查/runtime"),
    前缀: /^改单表-\d{8}-\d+\.json$/,
    列表键: "待处理",
    扫了什么: (j, 条) => `扫 ${j.数据行 ?? "?"} 行数据，待处理 ${条} 条`,
    // 2026-12-07 老板截图：明细页看不到 H 列「是否已同步至平台」，无法一眼判断处理没处理。
    //   判据列就是 H 列空＝待处理；这里原样显示 H 列原文，不翻译、不重算。
    H列键: "H列(同步状态)",
    H列候选: ["是否已同步至平台", "已同步至平台", "同步状态", "是否同步", "H列", "H列(同步状态)"],
    H列空文: "未同步(空)",
    H列缺文: "未填(未处理)",
    列: [
      ["行号", 6],
      ["平台订单号", 22],
      ["店铺", 20],
      ["改单原因", 36],
      ["新单号", 26],
      ["H列(同步状态)", 14],
    ],
  },
  "17": {
    名: "天猫退款申诉检查（插旗＋登记交接表）",
    目录: 仪琳复查目录,
    前缀: /^复查报告-tmall-\d{8}-\d+\.json$/,
    列表键: "results",
    // 空结果就老实说「尚未产出今日汇总」（老板 2026-12-07 原话口径）
    空说明: "尚未产出今日汇总（今天还没有天猫退款申诉复查报告）——该项今天还没跑。",
    扫了什么: (j, 条) =>
      `报告 ${j.orderCount ?? "?"} 单（${Object.entries(j.summary || {})
        .map(([k, v]) => `${k} ${v}`)
        .join("／") || "无分类"}），待处理 ${条} 条`,
    插旗回读真源: true,
    // 报告里的字段是嵌套的（erp.shopName / appeals[] / returned / warehouseReturned），
    //   这里只做「原样取、挑最近一次插旗回读」，不重算判定、不猜旗色。
    取值: (行, 键, 上下文) => {
      if (!行 || typeof 行 !== "object") return "";
      const 单号 = 行.orderId === null || 行.orderId === undefined ? "" : String(行.orderId);
      if (键 === "店铺") return String(行.erp?.shopName || 行.appeals?.[0]?.store || "");
      if (键 === "订单号") return 单号;
      if (键 === "金额") {
        const 金们 = (Array.isArray(行.appeals) ? 行.appeals : [])
          .map((a) => a?.refundAmountYuan ?? a?.refundAmount)
          .filter((v) => v !== null && v !== undefined && String(v).trim() !== "");
        return 金们.length ? 金们.map((v) => `¥${v}`).join("／") : "—";
      }
      const 回读 = 上下文?.插旗回读?.get(单号) || null;
      if (键 === "旗色") return 回读?.旗色 || "未插旗";
      if (键 === "插旗回读") return 回读?.回读 || "—";
      if (键 === "交接表登记") {
        if (行.returned === true) return "已登记";
        if (行.warehouseReturned === true) return "无（京东仓已退）";
        return "无";
      }
      if (键 === "判定依据") return String(行.category || "");
      return "";
    },
    // 颜色只跟着报告里已有的旗子/判定走：红旗亮红、橙旗黄、其余正常色。
    行色: (行) => {
      const 判定 = String(行?.category || "");
      const 旗 = String(行?.__插旗旗色 || "");
      if (/红/.test(旗) || /^风险/.test(判定)) return 状态色.失败;
      if (/橙/.test(旗) || /^待/.test(判定)) return 状态色.待办;
      return 状态色.正文;
    },    列: [
      ["店铺", 14],
      ["订单号", 22],
      ["金额", 10],
      ["旗色", 10],
      ["插旗回读", 12],
      ["交接表登记", 16],
      ["判定依据", 30],
    ],
  },
  "6": {
    名: "交接跟进表商品退回核对",
    目录: path.join(霍青桐专项, "金山文档交接跟进表检查/runtime"),
    前缀: /^售后问题待跟进-未完结-.*\.json$/,
    列表键: "未完结清单",
    // 2026-12-07 老板截图：「结论」列一片空白。03号 现在把核对结论落在 核对结论
    //   （能勾：京东仓已退回 / 非主单：仅登记配件 / 真未退回 / 未核：…），按顺序取第一个非空值，
    //   旧文件的 第三结局、原来的 结论 继续兼容；TUI 不重算、不猜。
    结论取: ["核对结论", "第三结局", "结论"],
    全表文件: "售后问题待跟进-全表.json",
    // issue #906：单号列不再写死在配置里——按候选列名从实际列头认（改单表/补差表叫法不同），
    //   见 单据备注.找单号列。
    扫了什么: (j, 条) =>
      `表内真实数据 ${j.表格规模?.真实数据行 ?? "?"} 行（未完结 ${j.统计?.未完结 ?? "?"}），清单 ${条} 条`,
    列: [
      ["行号", 6],
      // issue #902：老板要的是「表格里那格勾有没有勾上」——
      //   原样显示表里第 6 列的值（☐/☑），不翻译、不重算。
      ["是否已完结", 6, "已完结"],
      ["店铺", 12],
      ["单号", 22],
      // issue #902(a)：老板要能看出「这单勾了没/自动检测到什么/结论」——
      //   json 里本来就有这三个字段，这里只原样显示，不在 TUI 里重算。
      ["登记状态", 8],
      ["退回自动检测", 12],
      ["结论", 16],
      // 问题描述放最后：窗口有富余时多出来的宽度归它，不会把「结论」这列撑成空白条
      ["问题描述", 14],
    ],
  },
};

function 今天() {
  const d = new Date();
  const 年 = d.getFullYear();
  const 月 = String(d.getMonth() + 1).padStart(2, '0');
  const 日 = String(d.getDate()).padStart(2, '0');
  return { 紧凑: 年 + 月 + 日, 横线: 年 + '-' + 月 + '-' + 日 };
}

/** 取目录里最新的、文件名带今天日期的 json；离线/测试数据一律跳过。
 *  返回 null＝今天一份匹配文件都没有；仅离线=true＝有文件但全是离线/测试数据。
 *  为什么要跳过：#898 的根因就是「离线测试数据」的文件比在线结果新，看板挑了它，
 *  于是 0 行看起来跟「真没有」一模一样。这里只做看板侧兜底，源头另派。
 */
const 离线词 = /离线|测试数据|未读取在线源/;

/** 返回非空字符串＝这份文件是离线/测试数据，不能当在线结果 */
function 离线原因(文件名, 目录, 数据) {
  if (String(文件名).includes("离线") || String(目录).includes("离线")) return "文件名/目录含「离线」";
  if (!数据 || typeof 数据 !== "object") return "";
  const 通道 = [数据.读表通道, 数据.表, 数据.数据源]
    .map((x) => {
      if (x === null || x === undefined) return "";
      if (typeof x === "string") return x;
      try {
        return JSON.stringify(x);
      } catch {
        return String(x);
      }
    })
    .join(" ");
  return 离线词.test(通道) ? `数据自称离线/测试：${通道.replace(/\s+/g, " ").slice(0, 120)}` : "";
}

function 今日json(目录, 前缀) {
  let 名们;
  try {
    名们 = fs.readdirSync(目录);
  } catch {
    return null;
  }
  const 今 = 今天();
  // 两种文件名都认：未审核-20261202-090849.json 与 售后问题待跟进-未完结-2026-12-02T01-24-50.json
  const 命中 = 名们
    .filter((n) => 前缀.test(n) && (n.includes(今.紧凑) || n.includes(今.横线)))
    .sort()
    .reverse(); // 新→旧
  if (!命中.length) return null;

  const 跳过们 = [];
  for (const 名 of 命中) {
    const 路径 = path.join(目录, 名);
    let 数据;
    try {
      数据 = JSON.parse(fs.readFileSync(路径, "utf8"));
    } catch (错) {
      跳过们.push({ 文件: 名, 原因: `读不了：${错.message}` });
      continue;
    }
    const 原因 = 离线原因(名, 目录, 数据);
    if (原因) {
      跳过们.push({ 文件: 名, 原因 });
      continue;
    }
    return { 路径, 文件: 名, 数据, 修改时间: fs.statSync(路径).mtime, 跳过们 };
  }
  // 有今天的文件，但全被跳过：只剩离线测试数据
  return { 仅离线: true, 文件: null, 数据: null, 跳过们 };
}

function 有编号(编号) {
  return Boolean(来源表[String(编号)]);
}

/** 数据本身的口径（表名/读表通道/检查时间）——页面要能看出这是在线读的，还是离线测试数据。 */
/** 数据源 可能是字符串，也可能是 {文档名, 子表名} 对象——对象就取其中有意义的字段名拼成短文本，
 *  绝不把 [object Object] 丢到页面上（2026-12-07 老板截图）。 */
function 数据源文(值) {
  if (值 === null || 值 === undefined) return "";
  if (typeof 值 === "string") return 值;
  if (typeof 值 === "object") {
    const 主要 = [值.文档名 || 值.文档 || 值.文件名, 值.子表名 || 值.子表 || 值.工作表]
      .filter((x) => typeof x === "string" && x.trim());
    if (主要.length) return 主要.join(" / ");
    const 字串们 = Object.entries(值)
      .filter(([, v]) => typeof v === "string" && v.trim())
      .map(([k, v]) => `${k} ${v}`);
    if (字串们.length) return 字串们.join(" / ");
    try {
      return JSON.stringify(值).slice(0, 80);
    } catch {
      return "";
    }
  }
  return String(值);
}

function 来源注(数据) {
  const 段 = [];
  if (数据.检查时间) 段.push(`检查时间 ${数据.检查时间}`);
  if (数据.生成时间) {
    const 时 = new Date(数据.生成时间);
    段.push(`生成时间 ${Number.isNaN(时.getTime()) ? 数据.生成时间 : 时.toLocaleString("sv-SE")}`);
  }
  if (数据.子表) 段.push(`子表 ${数据.子表}`);
  if (数据.表) 段.push(`表 ${数据.表}`);
  // 文档名/子表名已经在「表」「子表」里写过的就不再重复一遍
  const 源文 = 数据源文(数据.数据源);
  const 已有文 = 段.join(" ");
  if (源文 && !源文.split(" / ").every((片) => 已有文.includes(片))) 段.push(`数据源 ${源文}`);
  if (数据.读表通道) 段.push(`读表通道 ${数据.读表通道}`);
  return 段.join("；");
}

function 是离线测试(数据) {
  return /离线|测试/.test(`${数据.表 || ""} ${数据.读表通道 || ""} ${数据源文(数据.数据源)}`);
}

/** H 列（是否已同步至平台）：有值原样显示；字段在但空＝未同步；字段压根没带＝未填。 */
function H列文(源, 行) {
  for (const 键 of 源.H列候选 || []) {
    if (!Object.prototype.hasOwnProperty.call(行, 键)) continue;
    const 值 = 行[键];
    const 文 = 值 === null || 值 === undefined ? "" : String(值).trim();
    return 文 || 源.H列空文;
  }
  return 源.H列缺文;
}

/** 天猫插旗回读：读 runtime/review/插旗-*.json（仪琳项目插旗工具落的回读），
 *  单号 → { 旗色(红旗/橙旗/绿旗), 回读(页面上真读到的菜单名) }。
 *  按修改时间旧→新覆盖：同一单以最近一次回读为准。读不到就空表，绝不猜旗色。 */
function 取插旗回读(目录) {
  const 表 = new Map();
  let 名们;
  try {
    名们 = fs.readdirSync(目录).filter((n) => /^插旗-.*\.json$/.test(n));
  } catch {
    return 表;
  }
  const 路径们 = 名们
    .map((n) => ({ n, p: path.join(目录, n) }))
    .map((x) => {
      try {
        return { ...x, 时: fs.statSync(x.p).mtimeMs };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => a.时 - b.时);
  for (const { p } of 路径们) {
    let j;
    try {
      j = JSON.parse(fs.readFileSync(p, "utf8"));
    } catch {
      continue;
    }
    const 操作们 = Array.isArray(j.操作) ? j.操作 : Array.isArray(j.operations) ? j.operations : [];
    for (const 操作 of 操作们) {
      if (!操作 || !操作.orderId) continue;
      表.set(String(操作.orderId), {
        旗色: String(操作.conceptual || ""),
        回读: String(操作.after?.text || ""),
        写入状态: String(操作.status || ""),
      });
    }
  }
  return 表;
}

/** 单个单元格取值：只原样取，不重算业务判断 */
function 单元值(源, 行, 键, 上下文 = null) {
  if (源.取值) return 源.取值(行, 键, 上下文) || "";
  if (源.H列键 && 键 === 源.H列键) return H列文(源, 行);
  // 结论列：按 源.结论取 候选顺序取第一个非空值（旧文件/新文件都能显示，不在 TUI 里重算）
  if (源.结论取 && 键 === "结论") {
    for (const k of 源.结论取) {
      const v = 行[k];
      if (v !== null && v !== undefined && String(v).trim()) return String(v);
    }
    return "";
  }
  const 值 = 行[键];
  return 值 === null || 值 === undefined ? "" : String(值);
}

/** 一行原始 json → 表格单元（只原样取值，不重算、不补全） */
function 行值(源, 行, 上下文 = null) {
  return 源.列.map(([键]) => 单元值(源, 行, 键, 上下文));
}

/** 显示用行值：布尔列转「是/空」，其余与 行值 完全一致（不重算业务判断） */
function 显示行值(源, 行, 上下文 = null) {
  const 是列 = 源.是列 || [];
  const 否列 = 源.否列 || [];
  return 源.列.map(([键]) => {
    if (源.取值) return 单元值(源, 行, 键, 上下文);
    if (源.H列键 && 键 === 源.H列键) return H列文(源, 行);
    const 值 = 行[键];
    if (是列.includes(键)) {
      if (值 === true) return "是";
      if (值 === false && 否列.includes(键)) return "否";
      return "";
    }
    // 其余列一律走 单元值，不在这里再抄一份取值逻辑（两处漂移就会新旧混用）
    return 单元值(源, 行, 键, 上下文);
  });
}

/** 一笔单的身份：行号＋订单号（缺哪个就只用有的那个），用于两段互斥去重 */
function 单键(行) {
  return `${行?.行号 ?? ""}|${行?.订单号 ?? ""}`;
}

/** #899：3 号两段——待处理（漏处理）＋全量镜像（全部未审核） */
function 项3分段(数据, 提示们) {
  const 待 = Array.isArray(数据.待处理) ? 数据.待处理 : null;
  const 段们 = [];
  if (待) {
    段们.push({
      标题: `待处理 ${待.length} 条`,
      行们: 待,
      行色们: 待.map(() => 状态色.失败),
    });
  }
  const 全 = 数据.全部未审核;
  if (!Array.isArray(全)) {
    提示们.push("这份结果是旧版脚本，没有全量镜像——空列表不代表真没有。请重跑 ERP 检查脚本。");
    return { 段们, 计数文: `待处理 ${待 ? 待.length : "—"} 条 · 全量 —（旧版脚本，没有全量镜像）` };
  }
  const 统计 = 数据.统计 || {};
  const 非电商 = 数据.非电商行数 ?? 统计.非电商 ?? "?";
  const 今天支付 = Array.isArray(数据.今天支付) ? 数据.今天支付.length : "?";
  const 已知例外 = Array.isArray(数据.已知例外) ? 数据.已知例外.length : "?";
  段们.push({
    标题: `全量 ${全.length} 条（非电商${非电商}/今天支付${今天支付}/已知例外${已知例外}）`,
    行们: 全,
    // 漏处理＝要人去处理＝亮红；其余是镜像里的正常单＝灰，不抢眼但看得见。
    行色们: 全.map((行) => (行.漏处理 === true ? 状态色.失败 : 状态色.未做)),
  });
  return { 段们, 计数文: `待处理 ${待 ? 待.length : "—"} 条 · 全量 ${全.length} 条` };
}

/** #897/2026-12-07：4 号两段互斥——「待处理（超7天未付）」＋「观察中（7天内未付）」。
 *  老板截图：超 7 天的单原来在「待处理 2 条」和「未付款 4 条（超7天 2）」各列一遍＝重复。
 *  现在按行号+订单号去重：第一段只放超 7 天（标「是」、亮红、按已过天数降序），
 *  第二段只放 7 天内的观察单（标「否」、正常色），一笔单只出现一次。
 */
function 项4分段(数据, 提示们) {
  const 待 = Array.isArray(数据.待处理) ? 数据.待处理 : null;
  const 未 = Array.isArray(数据.未付款) ? 数据.未付款 : null;
  const 段们 = [];
  const 已列 = new Set();

  // 第一段：超 7 天未付。以「未付款」里 超7天=true 的为准，
  //   再把「待处理」里没被覆盖的单补进来（旧版 json 的待处理没带 超7天 字段）。
  const 超行们 = [];
  for (const 行 of 未 || []) {
    if (行 && 行.超7天 === true) {
      超行们.push(行);
      已列.add(单键(行));
    }
  }
  for (const 行 of 待 || []) {
    if (!行 || 已列.has(单键(行))) continue;
    超行们.push({ ...行, 超7天: true });
    已列.add(单键(行));
  }
  // 越久的越先看
  超行们.sort((a, b) => (Number(b.已过天数) || 0) - (Number(a.已过天数) || 0));
  段们.push({
    标题: `待处理（超7天未付）${超行们.length} 条`,
    行们: 超行们,
    行色们: 超行们.map(() => 状态色.失败),
  });

  if (!未) {
    提示们.push("金山脚本还是旧版，拿不到未付款——空列表不代表真没有。请让 24 号把新版 AirScript 粘回文档后重跑。");
    return {
      段们,
      计数文: `未付款共 — 条：待处理（超7天）${超行们.length} 条 · 观察中（7天内）—`,
    };
  }

  // 第二段：7 天内未付的观察单——剔除第一段已列出的单（按行号+订单号），绝不重复显示。
  const 观察们 = 未
    .filter((行) => 行 && 行.超7天 !== true && !已列.has(单键(行)))
    .sort((a, b) => (Number(b.已过天数) || 0) - (Number(a.已过天数) || 0));
  段们.push({
    标题: `观察中（7天内未付）${观察们.length} 条`,
    行们: 观察们,
    行色们: 观察们.map(() => 状态色.正文),
  });

  return {
    段们,
    计数文: `未付款共 ${超行们.length + 观察们.length} 条：待处理（超7天）${超行们.length} 条 · 观察中（7天内）${观察们.length} 条`,
  };
}

/**
 * 交接跟进表「全表」：老板要看表格里已勾选的订单。#902 的回执里写了全表 9997 行，
 * 但明细页原来只列「未完结」18 行，所以他看不到 ☑。这里原样读 03号 导出的 matrix：
 *   matrix[0] 是表头，matrix[1..] 是数据行；不重算、不猜，缺文件就返回 null。
 */
function 取全表详情(源, 编号) {
  if (!源 || !源.全表文件) return null;
  const 文件 = path.join(源.目录, 源.全表文件);
  if (!fs.existsSync(文件)) return null;
  try {
    const j = JSON.parse(fs.readFileSync(文件, "utf8"));
    const matrix = Array.isArray(j.matrix) ? j.matrix : [];
    if (!matrix.length) return null;
    const 头 = matrix[0].map((x, i) => String(x || `第${i + 1}列`));
    const 宽表 = {
      "登记时间": 16,
      "店铺名称": 12,
      "ID/订单编号": 22,
      "问题描述": 28,
      "登记人": 8,
      "是否已完结": 8,
      "退回自动检测": 12,
      "备注": 24,
      "湖南": 8,
      "京东仓": 8,
      "撕单": 8,
      "理赔": 8,
      "异常件表": 8,
    };
    const 列头 = 头.map((文) => ({ 文, 宽: 宽表[文] || 10 }));
    const 列宽 = 列头.map((x) => x.宽);
    // 全表 matrix 里混着 9996 行，其中 7633 行只有公式空格（#N/A），不是真实订单。
    //   只保留前四列有内容的真实数据行：2363 行（☑2345 + ☐18），和 03号 统计一致。
    const 实质行 = (row) => [0, 1, 2, 3].some((i) => String((row && row[i]) ?? "").trim());
    const 行们 = matrix.slice(1).filter(实质行).map((row) => 头.map((_, i) => String((row && row[i]) ?? "")));
    const 勾列 = 头.indexOf("是否已完结");
    const 已 = 勾列 >= 0 ? 行们.filter((r) => r[勾列] === "☑").length : null;
    const 未 = 勾列 >= 0 ? 行们.filter((r) => r[勾列] === "☐").length : null;
    const 数或杠 = (v) => (v === null ? "—" : v);
    return {
      编号,
      标题: `${源.名}（全表）`,
      文件: path.basename(文件),
      时间: fs.statSync(文件).mtime,
      列头,
      列宽,
      行们,
      说明: `全表模式：显示所有 ${行们.length} 行，含已勾选 ☑；按 Tab 切回未完结。`,
      计数文: `全表 ${行们.length} 行：☑已完结 ${数或杠(已)} / ☐未完结 ${数或杠(未)}`,
      提示们: [],
      全表: true,
    };
  } catch {
    return null;
  }
}

/**
 * 取一项的订单级明细。返回：
 *   { 编号, 标题, 文件, 时间, 列头, 列宽, 行们, 说明 }
 * 数据源拿不到时 行们=[]、说明 写清为什么（页面照实显示，不伪造空行）。
 */
function 取详情(编号) {
  const 源 = 来源表[String(编号)];
  if (!源) {
    return { 编号, 标题: "无订单级明细", 列头: [], 列宽: [], 行们: [], 说明: "这一项没有落订单明细的 runtime 文件，看巡检单备注和回执。" };
  }
  const 全表 = String(编号) === "6" ? 取全表详情(源, 编号) : null;
  const 文 = 今日json(源.目录, 源.前缀);
  if (!文) {
    return {
      编号,
      标题: 源.名,
      列头: [],
      列宽: [],
      行们: [],
      说明: 源.空说明 || `今天（${今天().紧凑}）还没生成 ${path.basename(源.目录)} 的结果文件——该项今天可能还没跑。`,
      来源注: "",
      来源警告: false,
      只有离线: false,
      全表,
    };
  }
  if (文.仅离线) {
    const 名们 = (文.跳过们 || []).map((x) => x.文件).join("、");
    return {
      编号,
      标题: 源.名,
      文件: "",
      时间: null,
      列头: [],
      列宽: [],
      行们: [],
      说明: `本轮只有离线测试数据，真实数据要重跑在线读表（已跳过 ${(文.跳过们 || []).length} 份：${名们}）。`,
      来源注: "",
      来源警告: true,
      只有离线: true,
      跳过们: 文.跳过们 || [],
      计数文: "无在线结果",
      全表,
    };
  }
  const 有列表键 = Object.prototype.hasOwnProperty.call(文.数据, 源.列表键);
  const 全 = 有列表键 && Array.isArray(文.数据[源.列表键]) ? 文.数据[源.列表键] : [];
  const 注 = 来源注(文.数据);
  const 列头 = 源.列.map(([键, 宽, 名]) => ({ 文: 名 || 键, 宽 }));
  const 列宽 = 源.列.map(([, 宽]) => 宽);
  const 跳过们 = Array.isArray(文.跳过们) ? 文.跳过们 : [];
  const 跳过注 = 跳过们.length
    ? `已跳过 ${跳过们.length} 份离线/测试数据（不算结果）：${跳过们.map((x) => x.文件).join("、")}`
    : "";
  // 17 号天猫：插旗回读要单独读 插旗-*.json（报告里只有判定分类，没有页面回读）
  const 上下文 = { 插旗回读: 源.插旗回读真源 ? 取插旗回读(源.目录) : null };

  // #897/#899：3/4 号改成两段式（待处理 + 全量镜像）；旧脚本缺镜像键时只给提示，绝不补 0 条。
  if (编号 === 3 || 编号 === 4) {
    const 提示们 = [];
    const 分段 = 编号 === 3 ? 项3分段(文.数据, 提示们) : 项4分段(文.数据, 提示们);
    const 段们 = 分段.段们.map((段) => ({ ...段, 行们: 段.行们.map((行) => 显示行值(源, 行)) }));
    const 说明们 = [跳过注].filter(Boolean);
    return {
      编号,
      标题: 源.名,
      文件: 文.文件,
      时间: 文.修改时间,
      列头,
      列宽,
      行们: 段们.length ? 段们[0].行们 : [],
      段们,
      计数文: 分段.计数文,
      提示们,
      说明: 说明们.join("；"),
      来源注: 注,
      来源警告: false,
      只有离线: false,
      跳过们,
      全表,
    };
  }

  const 行们 = 全.map((行) => 行值(源, 行, 上下文));
  // 有 行色 配置的项（当前就 17 号天猫：红旗亮红、橙旗黄）就拿分段渲染，
  //   颜色只跟着报告/回读里已有的旗子走，不做额外判定。
  const 段们 = 源.行色
    ? [
        {
          标题: `共 ${行们.length} 条`,
          行们,
          行色们: 全.map((行) => 源.行色(行, 上下文)),
        },
      ]
    : null;
  let 说明 = 行们.length ? "" : `本轮${源.扫了什么(文.数据, 行们.length)}；结果文件已生成，这是真 0 条，不是没抓到。`;
  if (!有列表键) {
    说明 = `结果文件里没有「${源.列表键}」字段（现有字段：${Object.keys(文.数据).join("、")}）——是本轮字段变了，不是 0 条。`;
  }
  if (跳过注) 说明 = [说明, 跳过注].filter(Boolean).join("；");

  // issue #902：交接跟进表的「是否已完结」原字符是老板直接要看的事实。
  //   全表行数/已完结数只从 json 统计里取，缺了就写「—」，绝不在界面里推算。
  let 计数文 = "";
  const 提示们 = [];
  if (源.行色) {
    if (typeof 源.计数文 === "function") {
      计数文 = 源.计数文(文.数据, 行们);
    } else {
      const 分类 = Object.entries(文.数据.summary || {})
        .map(([k, v]) => `${k} ${v}`)
        .join("／");
      计数文 = `共 ${行们.length} 单${分类 ? `（${分类}）` : ""}`;
    }
  }
  if (String(编号) === "6") {
    const 统计 = 文.数据.统计 || {};
    const 规模 = 文.数据.表格规模 || {};
    const 数或杠 = (v) => (Number.isFinite(v) ? v : "—");
    计数文 = `全表 ${数或杠(规模.真实数据行)} 行：☑已完结 ${数或杠(统计.已完结)} / ☐未完结 ${数或杠(统计.未完结)}`;
    // 旧 json 没把这一列带出来：行内写「—」，再明说要重跑，不许显示 ☐ 假装没勾。
    const 有勾选键 = 全.length > 0 && 全.every((行) => 行 && Object.prototype.hasOwnProperty.call(行, "是否已完结"));
    if (全.length > 0 && !有勾选键) {
      const 位 = 源.列.findIndex(([键]) => 键 === "是否已完结");
      if (位 >= 0) for (const r of 行们) r[位] = "—";
      提示们.push("—（这份结果没带「是否已完结」，要重跑交接表检查）");
    }
  }
  return {
    编号,
    标题: 源.名,
    文件: 文.文件,
    时间: 文.修改时间,
    列头,
    列宽,
    行们,
    段们,
    说明,
    计数文,
    提示们,
    来源注: 注,
    来源警告: 是离线测试(文.数据),
    只有离线: false,
    跳过们,
    全表,
  };
}

module.exports = { 取详情, 有编号, 来源表, 来源注, 是离线测试, 离线原因, 行值, 显示行值, 数据源文 };
