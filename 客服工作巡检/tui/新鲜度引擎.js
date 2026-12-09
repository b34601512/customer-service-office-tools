// 数据新鲜度引擎：统一管理客服巡检所有子项目的数据新鲜度计算、自定义自动刷新周期与手动/自动刷新。
// 参照 1号（客服超时督办）新鲜度口径：秒级亮绿 / 分钟级亮黄 / 超阈值亮红，进度条 █ + ░。
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { 着色 } = require("D:/硅基公司/共享/工具/tui/ansi.js");
const 检测 = require("./检测");
const 重跑 = require("./重跑");
const 重跑命令 = require("./重跑命令");
const { 清一项缓存 } = require("./进度");

const 项目根 = path.resolve(__dirname, "..");
const 默认配置路径 = path.join(项目根, "runtime", "新鲜度配置.json");

// 内存态：记录各子项目最近一次主动/自动触发刷新的时间戳（毫秒）
const 最近触发 = new Map();

function 配置路径(自定义路径) {
  return 自定义路径 || process.env.FRESHNESS_CONFIG_PATH || 默认配置路径;
}

function 读配置(文件路径) {
  const p = 配置路径(文件路径);
  try {
    const 原 = JSON.parse(fs.readFileSync(p, "utf8"));
    return 原 && typeof 原 === "object" ? 原 : {};
  } catch {
    return {};
  }
}

function 存配置(配置, 文件路径) {
  const p = 配置路径(文件路径);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(配置, null, 2) + "\n", "utf8");
  return p;
}

/**
 * 解析用户输入的时间文本为秒数：
 *   "0" / "关" / "off" → 0
 *   "30" / "30s" / "30秒" → 30
 *   "5m" / "5分" / "5分钟" → 300
 *   "1h" / "1时" / "1小时" → 3600
 * 非法返回 null。
 */
function 解析时长输入(文本) {
  const s = String(文本 ?? "").trim().toLowerCase();
  if (!s) return null;
  if (s === "0" || s === "关" || s === "关闭" || s === "off") return 0;
  const m = s.match(/^(\d+(?:\.\d+)?)\s*(s|秒|m|分|分钟|h|时|小时)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n < 0) return null;
  const u = m[2] || "s";
  if (u === "m" || u === "分" || u === "分钟") return Math.round(n * 60);
  if (u === "h" || u === "时" || u === "小时") return Math.round(n * 3600);
  return Math.round(n);
}

function 格式化间隔(秒) {
  const n = Number(秒 || 0);
  if (!Number.isFinite(n) || n <= 0) return "关";
  if (n < 60) return `${Math.round(n)}秒`;
  if (n < 3600) {
    const 分 = Math.floor(n / 60);
    const 余 = Math.round(n % 60);
    return 余 > 0 ? `${分}分${余}秒` : `${分}分`;
  }
  const 时 = Math.floor(n / 3600);
  const 余分 = Math.floor((n % 3600) / 60);
  return 余分 > 0 ? `${时}时${余分}分` : `${时}时`;
}

function 格式化倒计时(秒) {
  const n = Math.max(0, Math.floor(Number(秒 || 0)));
  const 分 = Math.floor(n / 60);
  const 余 = n % 60;
  return `${String(分).padStart(2, "0")}:${String(余).padStart(2, "0")}`;
}

function 取默认有效期秒(编号) {
  const 判 = 检测.判据 && 检测.判据[Number(编号)];
  const 分 = 判 && Number(判.有效期分钟);
  return Number.isFinite(分) && 分 > 0 ? 分 * 60 : 1800;
}

function 取项配置(编号, 文件路径) {
  const 全 = 读配置(文件路径);
  const 项 = 全[String(编号)] || {};
  const 自动刷新秒 = Number.isFinite(Number(项.自动刷新秒)) && Number(项.自动刷新秒) >= 0 ? Number(项.自动刷新秒) : 0;
  const 阈值秒 =
    Number.isFinite(Number(项.阈值秒)) && Number(项.阈值秒) > 0
      ? Number(项.阈值秒)
      : 自动刷新秒 > 0
        ? 自动刷新秒
        : 取默认有效期秒(编号);
  return { 自动刷新秒, 阈值秒 };
}

function 设自动刷新(编号, 秒数, 文件路径) {
  const 秒 = Math.max(0, Math.round(Number(秒数) || 0));
  const 全 = 读配置(文件路径);
  const 键 = String(编号);
  const 旧 = 全[键] && typeof 全[键] === "object" ? 全[键] : {};
  全[键] = { ...旧, 自动刷新秒: 秒 };
  存配置(全, 文件路径);
  if (秒 > 0) 记已触发(编号);
  return 全[键];
}

function 扫最新文件时间Ms(目标路径, 深度 = 0) {
  try {
    const st = fs.statSync(目标路径);
    if (st.isFile()) return st.mtimeMs;
    if (st.isDirectory() && 深度 < 3) {
      let 最大 = 0;
      for (const 名 of fs.readdirSync(目标路径)) {
        const 全 = path.join(目标路径, 名);
        const t = 扫最新文件时间Ms(全, 深度 + 1);
        if (t > 最大) 最大 = t;
      }
      return 最大;
    }
  } catch {
    return 0;
  }
  return 0;
}

/** 实时读取某项最新数据时间戳（毫秒）；优先读 检测.js 判据产物，其次备选时间 */
function 取数据时间Ms(编号, 备选时间) {
  const 判 = 检测.判据 && 检测.判据[Number(编号)];
  let 最大 = 0;
  if (判 && Array.isArray(判.文件)) {
    for (const f of 判.文件) {
      const t = 扫最新文件时间Ms(f);
      if (t > 最大) 最大 = t;
    }
  }
  if (最大 > 0) return 最大;
  if (备选时间 instanceof Date) return 备选时间.getTime();
  const 转 = Number(备选时间);
  if (Number.isFinite(转) && 转 > 0) return 转;
  if (typeof 备选时间 === "string" && 备选时间) {
    const d = Date.parse(备选时间);
    if (Number.isFinite(d)) return d;
  }
  return 0;
}

function 格式化时钟(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return "未采集";
  const d = new Date(ms);
  const p = (v) => String(v).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function 格式化年龄(秒, 简短 = false) {
  if (!Number.isFinite(秒) || 秒 < 0) return 简短 ? "未采集" : "暂无";
  if (秒 < 60) return `${Math.floor(秒)}${简短 ? "秒前" : " 秒前"}`;
  if (秒 < 3600) return `${Math.floor(秒 / 60)}${简短 ? "分前" : " 分钟前"}`;
  return `${Math.floor(秒 / 3600)}${简短 ? "时前" : " 小时前"}`;
}

function 算新鲜度(编号, 备选时间, nowMs = Date.now(), 文件路径) {
  const { 自动刷新秒, 阈值秒 } = 取项配置(编号, 文件路径);
  const lastUpdatedMs = 取数据时间Ms(编号, 备选时间);
  const hasData = lastUpdatedMs > 0;
  const ageSeconds = hasData ? Math.max(0, Math.floor((Number(nowMs) - lastUpdatedMs) / 1000)) : null;
  const stale = hasData ? ageSeconds >= 阈值秒 : true;
  const color = !hasData ? "gray" : stale ? "brightRed" : ageSeconds < 60 ? "brightGreen" : "brightYellow";

  let nextRefreshInSeconds = null;
  if (自动刷新秒 > 0) {
    const 基准 = 最近触发.get(String(编号)) || lastUpdatedMs || Number(nowMs);
    const 已过 = Math.max(0, Math.floor((Number(nowMs) - 基准) / 1000));
    nextRefreshInSeconds = Math.max(0, 自动刷新秒 - 已过);
  }

  return {
    编号: Number(编号),
    lastUpdatedMs,
    lastClock: 格式化时钟(lastUpdatedMs),
    ageSeconds,
    ageText: 格式化年龄(ageSeconds, false),
    shortAgeText: 格式化年龄(ageSeconds, true),
    stale,
    thresholdSeconds: 阈值秒,
    color,
    autoRefreshSeconds: 自动刷新秒,
    nextRefreshInSeconds,
  };
}

function 渲染新鲜度条(编号, 备选时间, 宽 = 16, nowMs = Date.now(), 文件路径, 选项 = {}) {
  const s = 算新鲜度(编号, 备选时间, nowMs, 文件路径);
  const barW = Math.max(4, Number(宽) || 16);
  let bar;
  if (s.ageSeconds === null) {
    bar = 着色("░".repeat(barW), "gray");
  } else {
    const ratio = Math.max(0, Math.min(1, 1 - s.ageSeconds / Math.max(1, s.thresholdSeconds)));
    const filled = Math.round(ratio * barW);
    bar = 着色("█".repeat(filled), s.color) + 着色("░".repeat(barW - filled), "gray");
  }
  const 自动段 =
    s.autoRefreshSeconds > 0
      ? `自动:${格式化间隔(s.autoRefreshSeconds)}(剩${格式化倒计时(s.nextRefreshInSeconds)})`
      : "自动:关";
  const 手动提示 = 选项.手动提示 || (重跑命令.有命令(编号) ? "F5/F6 手动" : "F5 刷新");
  return (
    着色("新鲜度 ", "white") +
    `[${bar}] ` +
    着色(s.ageText, s.color) +
    着色(` (${s.lastClock}) · ${自动段} · F11/T 设自动 · ${手动提示}`, "white")
  );
}

function 渲染清单格(编号, nowMs = Date.now(), 文件路径) {
  const s = 算新鲜度(编号, null, nowMs, 文件路径);
  const 自动后缀 = s.autoRefreshSeconds > 0 ? ` /${格式化间隔(s.autoRefreshSeconds)}` : "";
  return {
    文: `${s.shortAgeText}${自动后缀}`,
    对齐: "right",
    色: s.color,
  };
}

function 记已触发(编号, nowMs = Date.now()) {
  最近触发.set(String(编号), Number(nowMs));
}

/** 找出第一个到期需要自动刷新的子项目编号；没有则返回 null */
function 检查到期自动刷新(编号列表, nowMs = Date.now(), 文件路径, 取时间Ms) {
  const 全 = 读配置(文件路径);
  const 取时间 = typeof 取时间Ms === "function" ? 取时间Ms : (号) => 取数据时间Ms(号, null);
  for (const 号 of 编号列表) {
    const cfg = 全[String(号)];
    const 自动 = cfg && Number(cfg.自动刷新秒);
    if (!Number.isFinite(自动) || 自动 <= 0) continue;
    const 基准 = 最近触发.get(String(号)) || 取时间(号) || 0;
    if (基准 <= 0) {
      记已触发(号, nowMs);
      continue;
    }
    if ((Number(nowMs) - 基准) / 1000 >= 自动) {
      return Number(号);
    }
  }
  return null;
}

/** 统一手动/自动刷新入口：有只读重跑命令的走后台重跑，其余走重检产物+清缓存 */
function 执行刷新(编号, 回调) {
  const 号 = Number(编号);
  记已触发(号);
  if (重跑命令.有命令(号)) {
    重跑.重跑一项(号, (结果) => {
      记已触发(号);
      清一项缓存(号);
      if (typeof 回调 === "function") 回调(结果);
    });
    return { 方式: "后台重跑" };
  }
  setImmediate(() => {
    try {
      清一项缓存(号);
      const t = 取数据时间Ms(号, null);
      if (typeof 回调 === "function") {
        回调({ 好: true, 编号: 号, 仅重读: true, 时间Ms: t });
      }
    } catch (e) {
      if (typeof 回调 === "function") {
        回调({ 好: false, 编号: 号, 错: (e && e.message) || String(e) });
      }
    }
  });
  return { 方式: "重读产物" };
}

module.exports = {
  配置路径,
  读配置,
  存配置,
  解析时长输入,
  格式化间隔,
  格式化倒计时,
  取默认有效期秒,
  取项配置,
  设自动刷新,
  取数据时间Ms,
  算新鲜度,
  渲染新鲜度条,
  渲染清单格,
  记已触发,
  检查到期自动刷新,
  执行刷新,
};
