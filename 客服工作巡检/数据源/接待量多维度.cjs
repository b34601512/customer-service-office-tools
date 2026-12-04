#!/usr/bin/env node
// 接待量多维度·只读读取器（#896 数据侧 · W18 2026-12-04）
//
// 一句话：给一个日期（或一个区间），把「售后接待量」相关的四路数各读一遍，输出一份固定结构的 JSON。
// 界面怎么显示不在这里（下一棒改 tui/）；这里只负责「数从哪来、窗口是哪一段、缺什么」。
//
// 用法：
//   node 数据源/接待量多维度.cjs                      # 默认今天（单日）
//   node 数据源/接待量多维度.cjs --日期 2026-12-04
//   node 数据源/接待量多维度.cjs --起 2026-11-01 --止 2026-11-30   # 区间（现有报表页就是按期间看的）
//   node 数据源/接待量多维度.cjs --日期 2026-12-04 --漂亮=false
// 退出码：0＝跑完（缺口照写进输出，不算失败）；2＝参数错。
//
// 三条硬规矩（#896 老板原话「取值时间范围要一致」）：
//   1. 值只回答「这个窗口」；取不到就是 null，绝不拿别的窗口的数冒充，也不补 0。
//   2. 每一维都带真实窗口（时间范围）；窗口不一样、或窗口一样但边界规则不一样的，在「时间范围」里标出来，不悄悄对齐。
//   3. 纯只读：不写任何表、不连后台、不发消息、不落任何文件（只往 stdout 打）。
//
// 四路真源（要改路径只改这一段）：
//   直接接待  9号《客服数据总表》数据明细「接待会话量」（岗位=售后）；明细没有该窗口时退回 9号 单日快照
//   电话接听  5号 downloads/呼入明细(起--止).xls 行数
//   电话外呼  5号 downloads/呼出明细(起--止).xls 行数
//   小蟹私域  1号 督办台 runtime/session-stats/{日}.jsonl ∪ 补录/{日}.jsonl（按会话id 去重）
const fs = require("node:fs");
const path = require("node:path");

// ── 真源路径（唯一一处）──────────────────────────────────────────────────
// 三个根目录允许用环境变量指到别处：**只用于离屏验收造「取不到」的场景**
//   （例如 接待量_五号根 指到空目录，证明界面显示 — 而不是 0）。日常跑批不设；
//   设了也不改口径与算法，只是换个目录读。
function 根(名, 默认) {
  const v = process.env[名];
  return v && String(v).trim() ? String(v).trim().replace(/\\/g, "/") : 默认;
}
const 九号 = 根("接待量_九号根", "D:/硅基公司/员工/03.巡检员·霍青桐/专项/9.客服数据自动更新");
const 五号 = 根("接待量_五号根", "D:/硅基公司/员工/03.巡检员·霍青桐/专项/5.电话漏接分析/电话漏接分析后台");
const 一号 = 根("接待量_一号根", "D:/硅基公司/员工/03.巡检员·霍青桐/专项/1.客服超时督办");

const 九号明细 = "D:/桌面/办公文件/客服数据复盘/客服数据总表.xlsx"; // 9号 报表唯一数据源（报表引擎/数据源.cjs 的默认xlsx源）
const 九号快照目录 = path.join(九号, "outputs/报表/快照");
const 五号下载目录 = path.join(五号, "downloads");
const 一号会话目录 = path.join(一号, "runtime/session-stats");
const XLSX = path.join(九号, "node_modules/xlsx"); // 复用 9号 装好的 xlsx，不另装依赖

const 维度顺序 = ["直接接待", "电话接听", "电话外呼", "小蟹私域接待"];

// ── 小工具 ────────────────────────────────────────────────────────────────
function 参数(名) {
  const i = process.argv.indexOf(名);
  return i >= 0 ? process.argv[i + 1] : null;
}
function 今天() {
  return 本地日(new Date());
}
function 本地日(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function 是日期(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ""))) return false;
  const [y, m, d] = String(s).split("-").map(Number);
  const t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
}
function 时刻(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return `${本地日(d)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function 取mtime(文件) {
  try {
    return fs.statSync(文件).mtimeMs;
  } catch (_e) {
    return null;
  }
}
// 输出里的路径统一正斜杠
function 路(p) {
  return String(p).replace(/\\/g, "/");
}
// 姓名归一：去掉岗位后缀「（售后客服）」，让四路能对上同一个人
function 归名(s) {
  return String(s == null ? "" : s)
    .replace(/[（(][^）)]*[）)]\s*$/, "")
    .replace(/\s+/g, "")
    .trim();
}
function 取岗位(原文, 表里岗位) {
  if (表里岗位) return String(表里岗位).trim();
  const m = String(原文 == null ? "" : 原文).match(/[（(]([^）)]*)[）)]/);
  if (m && /售前|售后|组长|客服|主管/.test(m[1])) return m[1];
  return "";
}
function 数(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
function 按人输出(表) {
  return [...表.entries()]
    .map(([姓名, o]) => ({ 姓名, 岗位: o.岗位 || "", 值: o.值 }))
    .sort((a, b) => b.值 - a.值);
}
function 记账(表, 名, 值, 岗位) {
  const o = 表.get(名) || { 值: 0, 岗位: 岗位 || "" };
  o.值 += 值;
  if (!o.岗位 && 岗位) o.岗位 = 岗位;
  表.set(名, o);
}
function 加载xlsx() {
  try {
    return require(XLSX);
  } catch (_e) {
    return null;
  }
}
// Excel 日期序列号 → YYYY-MM-DD（同 9号 报表引擎/口径.cjs 的 EPOCH，不受本机时区影响）
const EPOCH = Date.UTC(1899, 11, 30);
function 序列号转日期(v) {
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return "";
  return new Date(EPOCH + Math.round(n) * 86400000).toISOString().slice(0, 10);
}
function 时长秒(v) {
  const m = String(v == null ? "" : v).match(/^(\d+):(\d{2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}
function 日期们(起, 止, 上限 = 400) {
  const out = [];
  let t = Date.parse(`${起}T00:00:00Z`);
  const e = Date.parse(`${止}T00:00:00Z`);
  while (t <= e && out.length < 上限) {
    out.push(new Date(t).toISOString().slice(0, 10));
    t += 86400000;
  }
  return out;
}

// ── 维度一：直接接待（9号）────────────────────────────────────────────────
// 口径（9号 口径说明.md「二、指标口径」）：接待量 ＝ Σ 接待会话量，取「咨询来源＝全部」（含转接）。
// 只要 客服岗位=售后 的行；按姓名跨店合并（同 9号 快照的做法）。
function 读直接接待(窗, 缺口) {
  const 结果 = {
    名: "直接接待",
    值: null,
    来源: "",
    时间范围: "",
    口径: "9号《客服数据总表》数据明细「接待会话量」按 客服岗位=售后 求和（一行＝一个客服在一家店一个统计期间；咨询来源＝全部，含转接）",
    _窗: "",
    _边界: "没有该窗口的数",
    _自然日: true,
  };

  const X = 加载xlsx();
  if (!X) {
    缺口.push(`直接接待：读不了 xlsx（${XLSX} 加载失败），需 02 号王语嫣确认 9号 node_modules 是否还在`);
    return 结果;
  }
  if (!fs.existsSync(九号明细)) {
    缺口.push(`直接接待：明细不存在（${路(九号明细)}），需 9号/霍青桐确认 9号 最近一次跑批是否落表`);
    return 结果;
  }

  let rows;
  try {
    const wb = X.readFile(九号明细);
    rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true });
  } catch (e) {
    缺口.push(`直接接待：明细读失败（${e.message}），需 9号/霍青桐查表是否被占用或损坏`);
    return 结果;
  }

  const 头行号 = rows.findIndex((r) => Array.isArray(r) && r.includes("统计开始日"));
  if (头行号 < 0) {
    缺口.push("直接接待：明细里找不到「统计开始日」表头行，表结构可能变了，需 9号/霍青桐确认");
    return 结果;
  }
  const 头 = rows[头行号];
  const 列 = {
    起: 头.indexOf("统计开始日"),
    止: 头.indexOf("统计结束日"),
    岗: 头.indexOf("客服岗位"),
    姓名: 头.indexOf("客服姓名"),
    量: 头.indexOf("接待会话量"),
  };
  if (Object.values(列).some((i) => i < 0)) {
    缺口.push(`直接接待：明细缺列（现有表头：${头.filter(Boolean).join("、")}），需 9号/霍青桐确认`);
    return 结果;
  }

  const 数据行们 = [];
  for (let i = 头行号 + 1; i < rows.length; i += 1) {
    const r = rows[i];
    if (!Array.isArray(r) || r[列.起] == null || r[列.起] === "") continue;
    数据行们.push({
      行号: i + 1, // Excel 实际行号
      起: 序列号转日期(r[列.起]),
      止: 序列号转日期(r[列.止]),
      岗: String(r[列.岗] || "").trim(),
      姓名: 归名(r[列.姓名]),
      量: 数(r[列.量]),
    });
  }
  if (!数据行们.length) {
    缺口.push("直接接待：明细里没有任何数据行，需 9号/霍青桐确认最近一次跑批");
    return 结果;
  }

  // A. 明细里正好有这一期（统计开始日＝窗.起 且 统计结束日＝窗.止）→ 最干净
  const 该期 = 数据行们.filter((x) => x.起 === 窗.起 && x.止 === 窗.止);
  if (该期.length) {
    const 售后 = 该期.filter((x) => x.岗 === "售后");
    const 人 = new Map();
    for (const x of 售后) 记账(人, x.姓名, x.量, "售后");
    return {
      ...结果,
      值: 售后.reduce((a, x) => a + x.量, 0),
      来源: `${路(九号明细)}（数据明细 第${该期[0].行号}~${该期[该期.length - 1].行号}行，共 ${该期.length} 行，其中售后 ${售后.length} 行）`,
      时间范围:
        窗.起 === 窗.止
          ? `${窗.起} 00:00~24:00（明细 统计开始日＝统计结束日＝${窗.起}）`
          : `${窗.起}~${窗.止}（明细 统计开始日~统计结束日，平台按所选区间累计/快照，见「边界」）`,
      口径: `${结果.口径}；这一期由 9号 跑批写入明细`,
      _窗: `${窗.起}~${窗.止}`,
      _边界:
        窗.起 === 窗.止
          ? "9号 明细单日（本地自然日）"
          : "9号 明细统计期间（日历起止，按区间累计；9号 快照逐日只升不降可证：11-21 7632 → 11-30 10294）",
      _自然日: true,
      按人: 按人输出(人),
    };
  }

  // B. 单日窗口 + 有 9号 单日快照（期-D_D.json）→ 用它，但必须写明「不是自然日累计」
  if (窗.起 === 窗.止) {
    const 快照文件 = path.join(九号快照目录, `期-${窗.起}_${窗.止}.json`);
    if (fs.existsSync(快照文件)) {
      try {
        const s = JSON.parse(fs.readFileSync(快照文件, "utf8"));
        const 售后 = (s.客服 || []).filter((p) => String(p.岗位 || "").trim() === "售后");
        if (售后.length) {
          const 人 = new Map();
          for (const p of 售后) 人.set(归名(p.姓名), { 值: 数(p.接待), 岗位: "售后" });
          缺口.push(
            `直接接待：${窗.起} 的值来自 9号 单日快照（不是明细单日行）；实测这个数不是「${窗.起} 当天」的量——` +
              `快照 期-2026-12-01_2026-12-01 售后合计 2683，11 月整月明细售后合计 10294（占 26%，一天应约 3%）；` +
              `口径说明.md 已写明天猫「按客服查看」导出无区间可选、是平台滚动窗口。需 9号/霍青桐 给单日明细口径`,
          );
          return {
            ...结果,
            值: 售后.reduce((a, p) => a + 数(p.接待), 0),
            来源: `${路(快照文件)}（客服[].接待，岗位=售后 ${售后.length} 人）`,
            时间范围: `9号 期 ${窗.起}~${窗.止}（值＝平台导出快照，非自然日累计）`,
            口径: `${结果.口径}；快照口径版本 ${s.口径版本 || "未记"}`,
            _窗: `${窗.起}~${窗.止}`,
            _边界: "9号 快照＝平台滚动窗口（不是本地自然日）",
            _自然日: false,
            按人: 按人输出(人),
          };
        }
      } catch (e) {
        缺口.push(`直接接待：单日快照读失败（${路(快照文件)}：${e.message}）`);
      }
    }
  }

  // C. 都没有 → null；把「明细里最近一期」当备选放出来（不冒充这个窗口）
  const 期们 = [...new Set(数据行们.map((x) => `${x.起}~${x.止}`))].sort();
  const 末年 = 数据行们.reduce((a, x) => (x.止 > a ? x.止 : a), "");
  const 末期 = 数据行们.filter((x) => x.止 === 末年);
  const 售后 = 末期.filter((x) => x.岗 === "售后");
  const 人 = new Map();
  for (const x of 售后) 记账(人, x.姓名, x.量, "售后");

  结果.来源 = `${路(九号明细)}（数据明细）`;
  结果.时间范围 = `没有 ${窗.文本} 这一窗口的数`;
  结果.备选 = {
    说明: "9号 明细里最新的一个统计期间（不是这个窗口，别拿它当这个窗口的数）",
    时间范围: `${末期[0].起}~${末年}`,
    值: 售后.reduce((a, x) => a + x.量, 0),
    来源: `${路(九号明细)}（数据明细 第${末期[0].行号}~${末期[末期.length - 1].行号}行，售后 ${售后.length} 行）`,
    按人: 按人输出(人),
  };
  缺口.push(
    `直接接待：没有 ${窗.文本} 这一窗口的数（明细现有期间 ${期们.join("、")}；9号 日常 T-2 单日跑批只出快照/PNG、不写明细）；` +
      `需 9号/霍青桐 确认「这个窗口的接待量」走明细还是快照，别拿统计期间顶当天`,
  );
  return 结果;
}

// ── 维度二/三：电话漏接（5号 呼入明细 / 呼出明细）────────────────────────
// 选文件：必须「一份表同时覆盖整个窗口」，否则不拼（拼两份会重复计数）。
function 选报表(前缀, 窗, 缺口, 维度) {
  if (!fs.existsSync(五号下载目录)) {
    缺口.push(`${维度}：5号 downloads 目录不存在（${路(五号下载目录)}），需 5号/霍青桐确认项目是否搬走`);
    return null;
  }
  const 全部 = fs.readdirSync(五号下载目录).filter((f) => f.startsWith(前缀) && /\.(xls|xlsx)$/i.test(f));
  const 有区间 = [];
  for (const f of 全部) {
    const m = f.match(/(\d{4})(\d{2})(\d{2})--(\d{4})(\d{2})(\d{2})/);
    if (!m) continue;
    有区间.push({
      文件: path.join(五号下载目录, f),
      起: `${m[1]}-${m[2]}-${m[3]}`,
      止: `${m[4]}-${m[5]}-${m[6]}`,
      mtime: 取mtime(path.join(五号下载目录, f)) || 0,
    });
  }
  const 覆盖 = 有区间.filter((x) => x.起 <= 窗.起 && 窗.止 <= x.止);
  if (!覆盖.length) {
    const 端 = 有区间.map((x) => `${x.起}~${x.止}`).sort();
    缺口.push(
      `${维度}：没有一份 ${前缀} 同时覆盖 ${窗.文本}（现有 ${端[0] || "无"} ~ ${端[端.length - 1] || "无"}）；` +
        `不拼两份表（会重复计数），需 5号/霍青桐 重下一次覆盖该窗口的报表`,
    );
    return null;
  }
  // 取最新下载的那份：越晚下载越全（实测教训：止=11-30 的那份是 11-30 当天下的，11-30 只到一半，
  // 11 月合计 634；12-02 之后下载的同样覆盖区间得 664。所以不看区间长短，只看下载时间新旧）
  覆盖.sort((a, b) => b.mtime - a.mtime);
  return 覆盖[0];
}

function 读电话(窗, 键, 缺口) {
  const 前缀 = 键 === "接听" ? "呼入明细" : "呼出明细";
  const 名 = 键 === "接听" ? "电话接听" : "电话外呼";
  const 时间列 = 键 === "接听" ? "呼入时间" : "呼出时间";
  const 结果 = {
    名,
    值: null,
    来源: "",
    时间范围: "",
    _窗: "",
    _边界: "本地自然日 00:00~24:00（按报表第 1 列时间戳）",
    _自然日: true,
    口径:
      键 === "接听"
        ? "5号 呼入明细 行数（一行＝一通已接通来电，含座席姓名空的行）；呼损明细不并入（5号 analysis.py 口径：合计＝呼入+呼出）"
        : "5号 呼出明细 行数（一行＝一次外呼，含未接通：通话时长 00:00:00）",
  };

  const 选中 = 选报表(前缀, 窗, 缺口, 名);
  if (!选中) return 结果;

  const X = 加载xlsx();
  if (!X) {
    缺口.push(`${名}：读不了 xls（${XLSX} 加载失败），需 02 号王语嫣确认 9号 node_modules 是否还在`);
    return 结果;
  }

  let 表, 行们;
  try {
    const wb = X.readFile(选中.文件);
    表 = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true });
    行们 = 表.slice(1);
  } catch (e) {
    缺口.push(`${名}：报表读失败（${路(选中.文件)}：${e.message}），需 5号/霍青桐查文件是否损坏`);
    return 结果;
  }

  const 头 = 表[0] || [];
  const i时间 = 头.indexOf(时间列);
  const i座席 = 头.findIndex((h) => String(h).includes("座席姓名") || String(h).includes("坐席姓名"));
  if (i时间 < 0) {
    缺口.push(`${名}：${path.basename(选中.文件)} 找不到「${时间列}」列，表头可能变了，需 5号/霍青桐确认`);
    return 结果;
  }

  const 当日 = 行们.filter((r) => {
    const d = String(r[i时间] || "").slice(0, 10);
    return d >= 窗.起 && d <= 窗.止;
  });
  const 人 = new Map();
  let 无座席 = 0;
  for (const r of 当日) {
    const 原 = String((i座席 >= 0 && r[i座席]) || "").trim();
    if (!原) 无座席 += 1;
    记账(人, 归名(原) || "（未标注座席）", 1, "");
  }

  // 窗口末尾是不是「还没过完」：报表覆盖到该日 ≠ 该日已结束。
  // 判据＝下载日 ≤ 窗口末日（当天或之前下的，末日的数一定不全；下载日之后下的才算跑完）。
  const 未完 = 选中.mtime ? 本地日(new Date(选中.mtime)) <= 窗.止 : false;

  结果.值 = 当日.length;
  结果.来源 =
    `${路(选中.文件)}（第 1 列「${时间列}」落在 ${窗.文本} 的行；` +
    `文件区间 ${选中.起}~${选中.止}，下载于 ${时刻(选中.mtime)}）`;
  结果.时间范围 =
    窗.起 === 窗.止
      ? `${窗.起} 00:00~24:00${未完 ? `（截至 ${时刻(选中.mtime)} 下载，当天未完）` : "（报表在当天之后下载，整日已跑完）"}`
      : `${窗.起}~${窗.止}（按第 1 列${时间列}的自然日逐日累计）${
          未完 ? `；报表 ${时刻(选中.mtime)} 下载，${窗.止} 只到那一刻` : ""
        }`;
  结果._窗 = `${窗.起}~${窗.止}`;
  结果.按人 = 按人输出(人);

  if (键 === "外呼") {
    const i通话 = 头.indexOf("通话时长");
    if (i通话 >= 0) {
      const 接通 = 当日.filter((r) => (时长秒(r[i通话]) || 0) > 0).length;
      结果.口径 += `；其中接通 ${接通} 通，未接通 ${当日.length - 接通} 通`;
    }
  }
  if (无座席) 结果.口径 += `；其中 ${无座席} 行座席姓名为空（计入合计，不归人）`;
  if (未完)
    缺口.push(
      `${名}：报表是 ${时刻(选中.mtime)} 下载的（≤ 窗口末日 ${窗.止}），${窗.止} 那天只到那一刻，值偏少`,
    );
  return 结果;
}

// ── 维度四：小蟹私域接待（1号 督办台 会话统计）────────────────────────────
// 真源：1号 runtime/session-stats/{日}.jsonl ∪ 补录/{日}.jsonl，按 会话id 去重留最早首条。
// 规则出处：1号 src/features/sessionStats/sessionStatsStore.js:250「跨日读行」。
// 这里不 require 那个模块：它一加载就起刷盘定时器（写入侧），读取器要保持零副作用；去重规则照抄并注明出处。
function 读小蟹(窗, 缺口) {
  const 结果 = {
    名: "小蟹私域接待",
    值: null,
    来源: "",
    时间范围: "",
    _窗: "",
    _边界: "UTC 截日 + 锚日（会话首条最早观测值的日期）",
    _自然日: false,
    口径:
      "1号 督办台 会话数（一行＝一个会话；主文件＋补录 按 会话id 去重，留首条时间最早那条）；剔除客服名=API 的平台账号；含售前/售后（按人里带岗位，要拆谁自己筛）",
  };

  const 日们 = 日期们(窗.起, 窗.止);
  const 行表 = new Map();
  let 主行数 = 0;
  let 补行数 = 0;
  const 有文件的日 = [];
  let 最晚写入 = 0;

  for (const 日 of 日们) {
    const 主 = path.join(一号会话目录, `${日}.jsonl`);
    const 补 = path.join(一号会话目录, "补录", `${日}.jsonl`);
    if (fs.existsSync(主) || fs.existsSync(补)) 有文件的日.push(日);
    for (const { 文件, 标记 } of [
      { 文件: 主, 标记: "主" },
      { 文件: 补, 标记: "补" },
    ]) {
      if (!fs.existsSync(文件)) continue;
      const mt = 取mtime(文件);
      if (mt && mt > 最晚写入) 最晚写入 = mt;
      for (const 行 of fs.readFileSync(文件, "utf8").split(/\r?\n/)) {
        if (!行.trim()) continue;
        let r;
        try {
          r = JSON.parse(行);
        } catch (_e) {
          continue; // 督办台正在写，最后一行可能没写完
        }
        const 归日 = String(r.归属日 || 日);
        if (归日 < 窗.起 || 归日 > 窗.止) continue;
        if (标记 === "主") 主行数 += 1;
        else 补行数 += 1;
        const 旧 = 行表.get(r.会话id);
        if (!旧) {
          行表.set(r.会话id, r);
          continue;
        }
        const a = Date.parse(旧.首条时间);
        const b = Date.parse(r.首条时间);
        if (Number.isFinite(b) && (!Number.isFinite(a) || b < a)) 行表.set(r.会话id, r);
      }
    }
  }

  if (!日们.length) {
    缺口.push(`小蟹私域接待：窗口 ${窗.文本} 算不出天数，需检查参数`);
    return 结果;
  }
  if (!有文件的日.length) {
    结果.来源 = 路(path.join(一号会话目录, `${窗.起}.jsonl`));
    结果.时间范围 = "没有这一窗口的会话统计文件";
    缺口.push(
      `小蟹私域接待：${窗.文本} 没有会话统计文件（${路(一号会话目录)} 下找不到），需 1号/霍青桐 确认督办台这几天是否在跑`,
    );
    return 结果;
  }

  const 全部 = [...行表.values()];
  if (!全部.length) {
    结果.来源 = 路(path.join(一号会话目录, `${窗.起}.jsonl`));
    结果.时间范围 = "文件在、0 行，真没会话还是没跑分不清";
    缺口.push(
      `小蟹私域接待：${窗.文本} 有文件但 0 行（主 ${主行数} 行 / 补录 ${补行数} 行），` +
        `分不清「真没会话」还是「督办台没跑」，需 1号/霍青桐 确认`,
    );
    return 结果;
  }

  const 人 = new Map();
  let 平台账号 = 0;
  for (const r of 全部) {
    const 原 = String(r.客服名 || "").trim();
    if (/^api$/i.test(原)) {
      平台账号 += 1;
      continue;
    }
    记账(人, 归名(原) || "（未标注客服）", 1, 取岗位(原));
  }

  let 未完 = false;
  if (窗.止 === 今天() && 最晚写入) 未完 = new Date(最晚写入).getHours() < 23;

  结果.值 = [...人.values()].reduce((a, o) => a + o.值, 0);
  结果.来源 =
    `${路(path.join(一号会话目录, 窗.起 === 窗.止 ? `${窗.起}.jsonl` : "*.jsonl"))}` +
    `${补行数 ? ` ＋ ${路(path.join(一号会话目录, "补录", 窗.起 === 窗.止 ? `${窗.起}.jsonl` : "*.jsonl"))}` : ""}` +
    `（主 ${主行数} 行 / 补录 ${补行数} 行，去重后 ${全部.length} 个会话；` +
    `覆盖 ${有文件的日.length}/${日们.length} 天；最后写入 ${最晚写入 ? 时刻(最晚写入) : "未知"}）`;
  结果.时间范围 =
    (窗.起 === 窗.止 ? `${窗.起} 00:00~24:00` : `${窗.起}~${窗.止}`) +
    `（按会话首条消息所在日；UTC 截日 + 锚日，实际班次 08:00~23:00${
      未完 ? `；截至 ${时刻(最晚写入)}，${窗.止} 未完` : ""
    }）`;
  结果._窗 = `${窗.起}~${窗.止}`;
  结果.按人 = 按人输出(人);
  if (平台账号) 结果.口径 += `；另有 ${平台账号} 条客服名=API 的会话未计入（平台账号，不是人）`;
  if (补行数 > 主行数) 结果.口径 += "；补录比主文件还多，说明这窗口里多数会话是事后补抓的";

  const 缺日 = 日们.filter((d) => !有文件的日.includes(d));
  if (缺日.length) {
    缺口.push(
      `小蟹私域接待：${窗.文本} 只有 ${有文件的日.length}/${日们.length} 天有文件，缺 ${缺日.length} 天（${缺日
        .slice(0, 8)
        .join("、")}${缺日.length > 8 ? "…" : ""}）；缺的天不能当 0，需 1号/霍青桐 确认督办台那几天是否在跑`,
    );
  }
  if (未完) 缺口.push(`小蟹私域接待：${窗.止} 的文件 ${时刻(最晚写入)} 还在写，值只是「截至那一刻」`);
  return 结果;
}

// ── 时间范围一致性（#896 老板特别点的一句）────────────────────────────────
// 三档结论，绝不悄悄对齐：
//   一致           窗口相同、边界也相同（都是本地自然日当天/整段累计）→ 可以直接横向比
//   同一窗口·边界不同  起止一样，但「一天/一段」怎么划不一样（UTC截日+锚日、平台滚动快照）→ 能看趋势，不能定账
//   不一致          窗口起止都不一样 → 先统一窗口
//   无法判断        有维度没取到数（null）→ 先说清缺什么
function 判一致(维度们) {
  const 各项 = {};
  const 边界 = {};
  for (const d of 维度们) {
    各项[d.名] = d.时间范围;
    边界[d.名] = d._边界 || "未知";
  }
  const 没取到 = 维度们.filter((d) => d.值 == null).map((d) => d.名);
  const 说明 = [
    `直接接待：${各项["直接接待"]}`,
    `电话接听／外呼：${各项["电话接听"]}`,
    `小蟹私域接待：${各项["小蟹私域接待"]}`,
  ];

  const 窗们 = 维度们.map((d) => d._窗 || "");
  let 结论;
  let 一致;
  if (没取到.length) {
    结论 = "无法判断";
    一致 = null;
    说明.push(`结论：没取到数（${没取到.join("、")}）——缺的不能当 0，也不能拿来比。`);
  } else if (!窗们[0] || !窗们.every((w) => w === 窗们[0])) {
    结论 = "不一致";
    一致 = false;
    说明.push(
      `结论：窗口不同（${维度们.map((d, i) => `${d.名}=${窗们[i] || "?"}`).join("；")}）→ 不能直接横向比大小；` +
        `要先把这几路都收到同一个窗口再比。`,
    );
  } else {
    const 非自然日 = 维度们.filter((d) => !d._自然日).map((d) => d.名);
    if (非自然日.length) {
      结论 = "同一窗口·边界不同";
      一致 = false;
      说明.push(
        `结论：窗口都是 ${窗们[0]}，但边界规则不同（${非自然日.join("、")} 不是本地自然日，见「边界」）→ ` +
          `能看趋势，不能拿它定「谁少干了」；要定账先统一边界。`,
      );
    } else {
      结论 = "一致";
      一致 = true;
      说明.push(`结论：四路都是 ${窗们[0]}（本地自然日），可以直接横向比。`);
    }
  }
  return { 结论, 一致, 各项, 边界, 说明 };
}

// ── 主流程 ───────────────────────────────────────────────────────────────
function 主() {
  if (process.argv.includes("--帮助") || process.argv.includes("-h")) {
    process.stdout.write(
      [
        "用法：node 数据源/接待量多维度.cjs [--日期 YYYY-MM-DD] [--起 YYYY-MM-DD --止 YYYY-MM-DD] [--漂亮=false]",
        "",
        "  四路只读数：直接接待(9号) / 电话接听+电话外呼(5号) / 小蟹私域接待(1号 督办台)",
        "  只读：不写表、不点后台、不发消息。取到 null 表示「没这个数」，不是 0。",
      ].join("\n") + "\n",
    );
    return;
  }

  let 起 = 参数("--起");
  let 止 = 参数("--止");
  const 日期 = 参数("--日期") || 今天();
  if (起 || 止) {
    if (!起 || !止) {
      process.stderr.write("--起 和 --止 要一起给（例如 --起 2026-11-01 --止 2026-11-30）\n");
      process.exit(2);
    }
  } else {
    起 = 日期;
    止 = 日期;
  }
  if (!是日期(起) || !是日期(止)) {
    process.stderr.write(`日期格式不对（要 YYYY-MM-DD）：--起 ${起} / --止 ${止}\n`);
    process.exit(2);
  }
  if (起 > 止) {
    process.stderr.write(`--起 ${起} 晚于 --止 ${止}\n`);
    process.exit(2);
  }

  const 窗 = { 起, 止, 单日: 起 === 止, 文本: 起 === 止 ? 起 : `${起}~${止}` };
  const 缺口 = [];
  const 跑 = (f, ...a) => {
    try {
      return f(...a);
    } catch (e) {
      缺口.push(`${f.name} 读的时候抛错（${e.message}），需 02 号王语嫣看代码`);
      return { 名: f.name, 值: null, 来源: "", 时间范围: "", 口径: "", _窗: "", _边界: "读取抛错", _自然日: true };
    }
  };
  const 维度们 = [
    跑(读直接接待, 窗, 缺口),
    跑(读电话, 窗, "接听", 缺口),
    跑(读电话, 窗, "外呼", 缺口),
    跑(读小蟹, 窗, 缺口),
  ].sort((a, b) => 维度顺序.indexOf(a.名) - 维度顺序.indexOf(b.名));

  const 输出 = {
    日期: 窗.文本,
    窗口: { 起, 止 },
    生成时间: 时刻(Date.now()),
    维度: 维度们.map((d) => {
      const o = { 名: d.名, 值: d.值, 来源: d.来源, 时间范围: d.时间范围, 口径: d.口径 };
      if (d.按人) o.按人 = d.按人;
      if (d.备选) o.备选 = d.备选;
      return o;
    }),
    时间范围: 判一致(维度们),
    缺口,
  };

  process.stdout.write(JSON.stringify(输出, null, 参数("--漂亮") === "false" ? 0 : 2) + "\n");
  process.exitCode = 0;
}

if (require.main === module) 主();
module.exports = { 读直接接待, 读电话, 读小蟹, 判一致, 归名, 序列号转日期, 是日期 };
