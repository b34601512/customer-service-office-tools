"use strict";
/**
 * 售后待办清单「按列填」整理规则（唯一一份，2026-12-22 老板令）。
 *
 * 为什么要有它：
 *   以前调用方把订单号/店铺都写进「待办事项」一列，列里空着；老板要求拆到「订单号」「店铺」两列，
 *   待办事项里不再冗余重复存单号和店名。规则放在写入口同目录，唯一写入口 写售后待办.cjs 统一调用，
 *   各调用方不用各抄一套正则（#1207）。
 *
 * 边界：
 *   - 只搬「本行自己的」订单号/店铺；运单号、服务单号、售后编号、税号、卖家备注引号里的参考号留在原文。
 *   - 18 位纯数字按天猫售后编号处理，不搬进「订单号」。
 *   - 不猜不完整单号（如「260805-」没有后缀时保留原样）。
 */

function 文本(值) {
  if (值 == null) return "";
  if (typeof 值 === "string") return 值;
  if (Array.isArray(值)) return 值.map((x) => (x && (x.text ?? "")) || "").join("");
  if (typeof 值 === "object") return String(值.text ?? 值.Text ?? "");
  return String(值);
}

// ---------- 店铺 ----------
// 具体名/代码写法在前，编号店在后；命中区间不重叠。
const 店规则 = [
  [/天猫\s*[｜|│]\s*dedakj旗舰店/gi, () => "天猫2店"],
  [/天猫\s*[｜|│]\s*德达旗舰店(?:\s*-\s*天猫)?/g, () => "天猫1店"],
  [/京东\s*[｜|│]\s*DEDAKJ器械旗舰店/g, () => "京东3店"],
  [/抖音\s*[｜|│]\s*抖音德达制氧机/g, () => "抖音德达制氧机"],
  [/抖音\s*[｜|│]\s*DEDAKJ官方旗舰店/g, () => "抖音DEDAKJ官方旗舰店"],
  [/抖音\s*[｜|│]\s*德达医疗器械旗舰店(?:（抖音）)?/g, () => "德达医疗器械旗舰店（抖音）"],
  [/拼多多\s*[｜|│]\s*DEDAKJ医疗器械官方旗舰店/g, () => "拼多多03店"],
  [/拼多多\s*[｜|│]\s*德达医疗旗舰店/g, () => "拼多多02店"],
  [/京东\s*jd0?(\d+)\s+[^\s，。；：:（）()|｜│]{0,20}?(?:旗舰店|专营店|店)/g, (m) => `京东${Number(m[1])}店`],
  [/京东\s*[·•・\-]?\s*DEDAKJ器械旗舰店/g, () => "京东3店"],
  [/京东\s*[·•・\-]?\s*DEDAKJ器械店/g, () => "京东3店"],
  [/京东\s*DEDAKJ德达医疗专卖店/g, () => "京东2店"],
  [/天猫\s*[·•・\-]?\s*德达旗舰店(?:\s*-\s*天猫)?/g, () => "天猫1店"],
  [/天猫\s+德达旗舰店/g, () => "天猫1店"],
  [/天猫\s*dedakj旗舰店/gi, () => "天猫2店"],
  [/天猫\s*德迩杰旗舰店/g, () => "天猫6店"],
  [/德迩杰旗舰店/g, () => "天猫6店"],
  [/拼多多\s*DEDAKJ医疗器械官方旗舰店/g, () => "拼多多03店"],
  [/拼多多\s*德达医疗旗舰店/g, () => "拼多多02店"],
  [/拼多多\s*DEDAKJ店/g, () => "拼多多03店"],
  [/拼多多\s*德达店/g, () => "拼多多02店"],
  [/有赞微商城\s*[·•・]?\s*德达富氧|德达富氧/g, () => "德达富氧（有赞微商城）"],
  [/抖音\s*[·•・\-]?\s*DEDAKJ官方旗舰店/g, () => "抖音DEDAKJ官方旗舰店"],
  [/DEDAKJ官方旗舰店/g, () => "抖音DEDAKJ官方旗舰店"],
  [/抖音\s*[·•・\-]?\s*德达医疗器械旗舰店(?:（抖音）)?/g, () => "德达医疗器械旗舰店（抖音）"],
  [/抖音\s*德达制氧机/g, () => "抖音德达制氧机"],
  [/dedakj抖音店/gi, () => "抖音DEDAKJ官方旗舰店"],
  [/京东\s*德达\s*0*(\d+)\s*店?/g, (m) => `京东${Number(m[1])}店`],
  [/京东\s*店铺\s*0*(\d+)\s*店?/g, (m) => `京东${Number(m[1])}店`],
  [/京东\s*0*(\d+)\s*[sS]\s*店?/g, (m) => `京东${Number(m[1])}S店`],
  [/京东\s*0*(\d+)\s*店/g, (m) => `京东${Number(m[1])}店`],
  [/京东\s*0*(\d+)(?![0-9A-Za-z])/g, (m) => `京东${Number(m[1])}店`],
  [/金东\s*0*(\d+)\s*店?/g, (m) => `京东${Number(m[1])}店`],
  [/(^|[^京东])京\s*0*(\d+)\s*店?/g, (m) => `京东${Number(m[2])}店`, 2],
  [/天猫\s*店铺\s*0*(\d+)\s*店?/g, (m) => `天猫${Number(m[1])}店`],
  [/天猫\s*0*(\d+)\s*店/g, (m) => `天猫${Number(m[1])}店`],
  [/(^|[^天猫])猫\s*0*(\d+)\s*店?/g, (m) => `天猫${Number(m[2])}店`, 2],
  [/拼多多\s*0*(\d+)\s*店/g, (m) => `拼多多${String(Number(m[1])).padStart(2, "0")}店`],
  [/拼多多\s*0*(\d+)(?=\s*(?:\d{6}-\d{15,16}|E\d{20,24}|\d{12,19}))/g, (m) => `拼多多${String(Number(m[1])).padStart(2, "0")}店`],
  [/(^|[^拼多多])拼\s*0*(\d+)\s*店?/g, (m) => `拼多多${String(Number(m[2])).padStart(2, "0")}店`, 2],
  [/抖音\s*店铺\s*0*(\d+)/g, (m) => `抖音${Number(m[1])}店`],
  [/抖音\s*0*(\d+)\s*店(?:\s*(德达旗舰店|dedakj旗舰店))?/g, (m) => {
    if (m[2] === "德达旗舰店") return "抖音03店德达旗舰店";
    if (m[2] && /dedakj/i.test(m[2])) return "抖音05店dedakj旗舰店";
    return `抖音${Number(m[1])}店`;
  }],
  [/DY0?5店?[^\s，。；：:（）()|｜│]{0,12}/gi, () => "抖音5店"],
  [/DY0?3店?[^\s，。；：:（）()|｜│]{0,12}/gi, () => "抖音3店"],
  [/\bJD0?3\b/gi, () => "京东3店"],
  [/\bJD0?2\b/gi, () => "京东2店"],
  [/(^|[^抖音])抖\s*0*(\d+)\s*店?/g, (m) => `抖音${Number(m[2])}店`, 2],
  [/\bpdd0?2\b/gi, () => "拼多多02店"],
  [/\bpdd0?3\b/gi, () => "拼多多03店"],
  [/\bjd0?2\b/gi, () => "京东2店"],
  [/\bjd0?3\b/gi, () => "京东3店"],
  [/京喜\s*0*(\d+)\s*店?/g, (m) => `京喜${Number(m[1])}店`],
  [/天猫店铺\s*0*(\d+)\s*店?/g, (m) => `天猫${Number(m[1])}店`],
  [/德达旗舰店/g, () => "天猫1店"],
];

/** 从文本提取店铺：返回 [{原始, 规范, start, end}]，按出现顺序。 */
function 提取店铺(文本值) {
  const s = String(文本值 || "");
  const found = [];
  const used = [];
  for (const [re, fmt, g] of 店规则) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(s)) !== null) {
      let start = m.index;
      let end = m.index + m[0].length;
      if (g) start += m[1] ? m[1].length : 0;
      while (end > start && /\s/.test(s[end - 1])) end--;
      if (end > start && !used.some(([a, b]) => start < b && end > a)) {
        found.push({ 原始: s.slice(start, end), 规范: fmt(m), start, end });
        used.push([start, end]);
      }
      if (m[0].length === 0) re.lastIndex++;
    }
  }
  found.sort((a, b) => a.start - b.start);
  return found;
}

/** 店铺身份：不同写法指向同一家店时用于去重（保留先给的展示名）。 */
function 店铺身份(名) {
  const s = String(名 || "").replace(/\s+/g, "");
  if (!s) return "";
  if (/^(?:天猫1店|德达旗舰店|德达旗舰店（?天猫）?)$/.test(s)) return "tm01";
  if (/^(?:天猫2店|DEDAKJ旗舰店|dedakj旗舰店（?天猫）?)$/i.test(s)) return "tm02";
  if (/^(?:天猫6店|德迩杰旗舰店)$/.test(s)) return "tm06";
  if (/^京东0?5[sS]店?$/.test(s)) return "jd5s";
  const jd = s.match(/^京东0?(\d+)店?$/);
  if (jd) return `jd${Number(jd[1])}`;
  const pdd = s.match(/^拼多多0?(\d+)店?$/);
  if (pdd) return `pdd${String(Number(pdd[1])).padStart(2, "0")}`;
  if (/^(?:抖音0?5店|抖音05店dedakj旗舰店|抖音DEDAKJ官方旗舰店)$/i.test(s)) return "dy05";
  if (/^(?:抖音0?3店|抖音03店德达旗舰店)$/.test(s)) return "dy03";
  const dy = s.match(/^抖音0?(\d+)店$/);
  if (dy) return `dy${String(Number(dy[1])).padStart(2, "0")}`;
  if (/^(?:德达富氧|德达富氧（有赞微商城）|有赞微商城德达富氧)$/.test(s)) return "youzan";
  return s;
}

// ---------- 订单号 ----------
const 订单正则 = /(?<![0-9A-Za-z])(?:E\d{20,24}|\d{6}-\d{15,16}|\d{12,19})(?![0-9])/g;

function 排除单号原因(文本值, idx, num) {
  const before = 文本值.slice(Math.max(0, idx - 24), idx);
  if (/^\d{18}$/.test(num)) return "18位疑似售后编号";
  if (/(申通|德邦|韵达|顺丰|中通|圆通|极兔|邮政|EMS|运单|快递单号|物流单号|服务单|售后单|退款编号|退款单|售后)\s*(?:件|号|单)?\s*$/i.test(before)) return "上下文是运单/服务单/售后";
  if (/税号\s*[：:]?\s*$/i.test(before)) return "税号";
  const lastOpen = 文本值.lastIndexOf("「", idx);
  const lastClose = 文本值.lastIndexOf("」", idx);
  if (lastOpen > lastClose && lastOpen >= 0) {
    const head = 文本值.slice(Math.max(0, lastOpen - 6), lastOpen);
    if (/备注/.test(head)) return "卖家备注引号里的参考号";
  }
  return "";
}

/** 从文本提取订单号：返回 [{原始, 规范, start, end}]。 */
function 提取订单号(文本值) {
  const s = String(文本值 || "");
  const out = [];
  const used = [];
  订单正则.lastIndex = 0;
  let m;
  while ((m = 订单正则.exec(s)) !== null) {
    const num = m[0];
    const start = m.index;
    const end = m.index + num.length;
    if (used.some(([a, b]) => start < b && end > a)) continue;
    if (排除单号原因(s, start, num)) continue;
    used.push([start, end]);
    out.push({ 原始: num, 规范: num, start, end });
  }
  return out;
}

// ---------- 文本清理 ----------
function 清理文本行(行) {
  let s = String(行 || "");
  s = s.replace(/\s+([，。；：、）)])/g, "$1");
  s = s.replace(/\s+([（(])/g, "$1");
  s = s.replace(/([（(])\s*[、，,；;]\s*/g, "$1");
  s = s.replace(/\s*[、，,；;]\s*([）)])/g, "$1");
  s = s.replace(/([（(])\s*([）)])/g, "");
  s = s.replace(/([：:])\s*[、，,；;]\s*/g, "$1");
  s = s.replace(/\s*[｜|│]\s*[｜|│]\s*/g, "｜");
  s = s.replace(/([：:])\s*[｜|│]\s*/g, "$1");
  s = s.replace(/([①②③④⑤⑥⑦⑧⑨])\s*[｜|│]\s*/g, "$1 ");
  s = s.replace(/([（(])\s*[｜|│]\s*/g, "$1");
  s = s.replace(/\s*[｜|│]\s*([）)])/g, "$1");
  s = s.replace(/\s*[｜|│]\s*$/g, "");
  for (let i = 0; i < 3; i++) s = s.replace(/([、，,；;])\s*[、，,；;]+/g, "$1");
  s = s.replace(/[ \t]{2,}/g, " ");
  s = s.replace(/([，。；：、])\s+/g, "$1");
  s = s.replace(/\s+[｜|│]/g, "｜");
  s = s.replace(/[｜|│]\s+/g, "｜");
  s = s.replace(/^[\s、，,；;：:｜|│/]+/, "");
  s = s.replace(/^(?:天猫|京东|拼多多|抖音)\s*订单\s*[：:]\s*/, "");
  s = s.replace(/^(?:【发票登记核查】)\s*订单\s*[（(]/, "$1（");
  s = s.replace(/^订单\s*[：:]\s*/, "");
  s = s.replace(/[\s、，,；;｜|│]+$/, "");
  s = s.replace(/([。！？])[，,]+/g, "$1");
  s = s.replace(/[ \t]{2,}/g, " ");
  return s;
}

function 拆清单号(值) {
  if (Array.isArray(值)) return 值.flatMap(拆清单号);
  return String(值 == null ? "" : 值)
    .split(/[，,、;；\s]+/)
    .map((x) => x.replace(/^订单\s*/, "").trim())
    .filter(Boolean);
}

/**
 * 把正文里的订单号/店铺拆进列，并去掉正文里的重复信息。
 * @param {{正文:string, 订单号?:string|string[], 店铺?:string|string[]}} 入参
 * @returns {{待办事项:string, 订单号:string, 店铺:string, 提取订单号:string[], 提取店铺:string[]}}
 */
function 整理正文(入参) {
  const 原正文 = String((入参 && 入参.正文) || "");
  const 入订单 = 拆清单号(入参 && 入参.订单号);
  const 入店铺 = Array.isArray(入参 && 入参.店铺) ? 入参.店铺 : 拆清单号(入参 && 入参.店铺);

  const 单命中 = 提取订单号(原正文);
  const 店命中 = 提取店铺(原正文);

  // 订单号合并去重（先入参、后正文）
  const 单们 = [];
  const 单集 = new Set();
  for (const x of [...入订单, ...单命中.map((m) => m.规范)]) {
    if (!x || 单集.has(x)) continue;
    单集.add(x);
    单们.push(x);
  }

  // 店铺合并：入参优先展示，按身份去重
  const 店们 = [];
  const 店身份集 = new Set();
  for (const raw of 入店铺) {
    const s = String(raw || "").trim();
    if (!s) continue;
    const id = 店铺身份(s);
    if (!id || 店身份集.has(id)) continue;
    店身份集.add(id);
    店们.push(s);
  }
  for (const m of 店命中) {
    const id = 店铺身份(m.规范);
    if (!id || 店身份集.has(id)) continue;
    店身份集.add(id);
    店们.push(m.规范);
  }

  // 正文删掉「已进列」的订单号 + 店铺
  let 工作 = 原正文;
  if (单命中.length || 店命中.length || 单们.length || 店们.length) {
    const spans = [];
    for (const m of 店命中) spans.push([m.start, m.end]);
    for (const m of 单命中) {
      let s = m.start;
      const 前缀 = 原正文.slice(Math.max(0, s - 16), s);
      if (!/未审核订单\s*$/.test(前缀)) {
        const mm = 前缀.match(/(订单号|订单)\s*$/);
        if (mm) s -= mm[0].length;
      }
      spans.push([s, m.end]);
    }
    spans.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const sp of spans) {
      if (!merged.length || sp[0] > merged[merged.length - 1][1]) merged.push([...sp]);
      else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], sp[1]);
    }
    for (const sp of merged) {
      while (sp[0] > 0 && /[ \t]/.test(原正文[sp[0] - 1])) sp[0]--;
      while (sp[1] < 原正文.length && /[ \t]/.test(原正文[sp[1]])) sp[1]++;
    }
    let 头 = 0;
    工作 = "";
    for (const [a, b] of merged) {
      工作 += 原正文.slice(头, a);
      头 = b;
    }
    工作 += 原正文.slice(头);

    // 入参带来的列值如果还在正文里，也按字面删掉（避免调用方又塞进正文）
    for (const tok of 单们) {
      if (tok.length < 8) continue;
      const 转义 = tok.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      工作 = 工作.replace(new RegExp(`(?<![0-9A-Za-z])${转义}(?![0-9])`, "g"), "");
    }
    for (const s0 of 店们) {
      if (!s0) continue;
      const 转义 = s0.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      工作 = 工作.replace(new RegExp(转义, "g"), "");
    }
    // 店命中的原始写法（如「天猫 dedakj旗舰店」）即使身份与入参相同也要删
    for (const m of 店命中) {
      const 转义 = m.原始.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      工作 = 工作.replace(new RegExp(转义, "g"), "");
    }
    // 单命中的原始写法（含引号外）
    for (const m of 单命中) {
      const 转义 = m.原始.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      工作 = 工作.replace(new RegExp(`(?<![0-9A-Za-z])${转义}(?![0-9])`, "g"), "");
    }

    // 没删到任何字就不做标点/空格整理（避免把调用方本来干净的正文改样）
    if (工作 !== 原正文) {
      const 行们 = 工作.split(/\r?\n/).map(清理文本行);
      const 非空 = 行们.filter((x) => x.trim());
      工作 = (非空.length ? 非空 : 行们.slice(0, 1)).join("\n").trim();
      if (!工作) 工作 = "（无补充说明）";
    }
  }

  return {
    待办事项: 工作,
    订单号: 单们.join("，"),
    店铺: 店们.join("，"),
    提取订单号: 单命中.map((m) => m.规范),
    提取店铺: 店命中.map((m) => m.规范),
  };
}

module.exports = {
  文本,
  提取店铺,
  提取订单号,
  店铺身份,
  整理正文,
};
