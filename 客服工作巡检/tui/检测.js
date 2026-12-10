// 检测.js · 每一项「现在到底有没有真东西」——参照 1号项目那种新鲜度，不靠巡检单上的勾
// 判据优先级：产物文件 mtime ＞ 进程 ＞ 接口读数时间。读不到就明说「未检测到」，绝不猜。
// 用法：node tui/检测.js --查     打印 9 项现状
//       const { 查全部, 查一项 } = require("./检测")
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const 根 = "D:/硅基公司/员工";
const 小工具 = "03.巡检员·霍青桐";
const 今天 = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });
const 昨天 = () => new Date(Date.now() - 864e5).toLocaleDateString("sv-SE", { timeZone: "Asia/Shanghai" });

// 9号停更口径（唯一一份，进度.js 也读这里）。
// 老板 2026-12-05 14:20：「绩效我已经做完了，客服数据可以开跑了」→ 12-03~12-04 停更两天，12-05 起已恢复开跑。
function 九号停更原因(日 = 今天()) {
  return 日 >= "2026-12-03" && 日 <= "2026-12-04" ? "做上月绩效考核停更（12-05 已恢复）" : "";
}

// 每一项怎么算「新鲜」：给个路径（或一组），拿最新 mtime；超过 有效期 就算旧
const 判据 = {
  15: {
    名: "1号 客服超时督办",
    文件: [`${根}/${小工具}/专项/1.客服超时督办/runtime/current-run.log`],
    有效期分钟: 30,
    附: () => 进程在跑(["startControlCenter.js", "src\\main.js", "main.js run"]),
  },
  1: {
    名: "5号 电话漏接分析",
    文件: [
      `${根}/${小工具}/专项/5.电话漏接分析/电话漏接分析后台/latest_download_result.json`,
      `${根}/${小工具}/专项/5.电话漏接分析/电话漏接分析后台/runtime`,
    ],
    有效期分钟: 26 * 60, // 呼损一天一拉，第二天下午前都算新鲜
    附: () => 进程在跑(["cli.py"]),
  },
  2: {
    名: "9号 客服数据更新",
    停更: () => 九号停更原因(),
    文件: [`${根}/${小工具}/专项/9.客服数据自动更新/outputs/报表`],
    有效期分钟: 26 * 60,
  },
  3: {
    名: "ERP 未审核",
    // #932：数据源改金山文档《ERP 未审核》——判据只看金山读取器落的快照目录，
    //   最新文件 mtime ＝最近一次成功读金山的时间（旧霍青桐 ERP 抓取目录不再算本页新鲜度）。
    文件: [`D:/桌面/木婉清/客服工作巡检/runtime/erp未审核金山`],
    有效期分钟: 26 * 60,
  },
  4: {
    名: "补差表",
    文件: [`${根}/25.补差费用申请专员·袁紫衣/runtime`, `${根}/${小工具}/专项/补差表检查/runtime`],
    有效期分钟: 26 * 60,
  },
  5: {
    名: "改单表",
    文件: [`${根}/${小工具}/专项/改单表检查/runtime`],
    有效期分钟: 26 * 60,
  },
  6: {
    名: "交接跟进表商品退回核对",
    文件: [
      `${根}/${小工具}/专项/金山文档交接跟进表检查/runtime`,
      `${根}/${小工具}/专项/金山文档交接跟进表检查/回执`,
    ],
    有效期分钟: 26 * 60,
  },
  12: {
    名: "发票自动化",
    文件: [`${根}/05.发票专员·李沅芷/专项/2.发票自动化/runtime`],
    有效期分钟: 6 * 60,
    附: () => 进程在跑(["总入口TUI.js"]),
  },
  17: {
    名: "天猫退款申诉检查",
    // 产物真源是 31 号项目的 复查报告-tmall-<日期>-<时间>.json；
    // 目录取最新 mtime 即可（报告、旗回读、巡检汇总都在这里落盘）。
    文件: [`${根}/31.天猫平台退款申诉专员·仪琳/专项/36.天猫平台退款申诉/runtime/review`],
    有效期分钟: 26 * 60,
  },
  13: {
    名: "22号 后台售后漏处理",
    文件: [
      // 只看「每日平台检查」那一份会低估新鲜度（逐店概览、单号补录才是最新读数）
      `${根}/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/runtime/每日平台检查`,
      `${根}/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/runtime/jd/概览-jd2.json`,
      `${根}/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/runtime/douyin/概览-douyin3.json`,
      `${根}/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目/runtime/明细补录.json`,
    ],
    有效期分钟: 6 * 60,
    // 原来还要求「漏处理TUI.js 在跑」。2026-12-03 子代理查清：全盘**没有**这个文件名，
    //   TUI 实际叫 tui/后台漏处理TUI.js 且是只读查看器（不联网不跑巡检），
    //   真入口是 scripts/checkAllPlatformsDaily.js。拿一个不存在的文件名当闸，永远核不到。
  },
};

function 进程在跑(关键字们) {
  try {
    const 全 = execFileSync(
      "powershell.exe",
      // 必须先设 UTF-8：否则 PowerShell 输出的是 GBK 乱码，中文关键字永远匹配不上（12/13 就因此被误判「进程没看到」）
      ["-NoProfile", "-Command", `[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter "Name='node.exe' or Name='python.exe' or Name='pythonw.exe'" | Select-Object -ExpandProperty CommandLine`],
      { encoding: "utf8", timeout: 25000 },
    );
    return 关键字们.some((k) => 全.includes(k));
  } catch {
    return null; // 查不了就是 null，不当作「没在跑」
  }
}

// 取一个路径（文件或目录）里最新的 mtime：目录递归两层，避免整盘扫
function 最新时间(目标) {
  try {
    const st = fs.statSync(目标);
    if (st.isFile()) return st.mtimeMs;
    let 最新 = st.mtimeMs;
    for (const 名 of fs.readdirSync(目标)) {
      if (名.startsWith(".")) continue;
      const 子 = path.join(目标, 名);
      try {
        const s2 = fs.statSync(子);
        if (s2.isFile()) 最新 = Math.max(最新, s2.mtimeMs);
        else if (s2.isDirectory()) {
          for (const 孙 of fs.readdirSync(子).slice(0, 50)) {
            try {
              const s3 = fs.statSync(path.join(子, 孙));
              if (s3.isFile()) 最新 = Math.max(最新, s3.mtimeMs);
            } catch {}
          }
        }
      } catch {}
    }
    return 最新;
  } catch {
    return null;
  }
}

function 文本(分钟) {
  if (分钟 === null) return "—";
  if (分钟 < 1) return "刚刚";
  if (分钟 < 60) return `${Math.round(分钟)} 分钟前`;
  if (分钟 < 48 * 60) return `${Math.round(分钟 / 60)} 小时前`;
  return `${Math.round(分钟 / 1440)} 天前`;
}

function 查一项(编号) {
  const 规 = 判据[编号];
  if (!规) return { 编号, 状态: "没判据", 文: "—", 说明: "还没接检测" };
  let 时间 = null;
  let 源 = "";
  for (const p of 规.文件 || []) {
    const t = 最新时间(p);
    if (t && (!时间 || t > 时间)) {
      时间 = t;
      源 = p;
    }
  }
  const 停更说 = 规.停更 ? 规.停更() : "";
  if (停更说) return { 编号, 状态: "按计划停更", 文: "月初停更", 分钟: null, 说明: 停更说, 源: "" };
  const 分钟 = 时间 ? Math.round((Date.now() - 时间) / 60000) : null;
  const 进程 = 规.附 ? 规.附() : undefined;
  const 旧 = 分钟 === null ? true : 分钟 > 规.有效期分钟;
  let 状态 = "新鲜";
  if (分钟 === null) 状态 = "未检测到";
  else if (旧) 状态 = "陈旧";
  const 说明 = [
    分钟 === null ? `没找到产物：${(规.文件 || []).map((x) => x.replace(根 + "/", "")).join(" | ")}` : `${文本(分钟)}（阈值 ${文本(规.有效期分钟)}）`,
    进程 === undefined ? "" : 进程 ? "进程在跑" : "进程没看到",
  ]
    .filter(Boolean)
    .join("；");
  return { 编号, 状态, 文: 分钟 === null ? "未检测到" : 文本(分钟), 分钟, 说明, 源 };
}

function 查全部() {
  return Object.keys(判据)
    .map((k) => 查一项(Number(k)))
    .sort((a, b) => a.编号 - b.编号);
}

const 缓存文件 = "D:/桌面/木婉清/.state/新鲜度.json";

function 写缓存() {
  const 表 = 查全部();
  const 项 = {};
  for (const x of 表) 项[x.编号] = { 状态: x.状态, 文: x.文, 说明: x.说明 };
  fs.mkdirSync(path.dirname(缓存文件), { recursive: true });
  fs.writeFileSync(缓存文件, JSON.stringify({ 生成: new Date().toISOString(), 项 }, null, 1), "utf8");
  return 表;
}

function 读缓存() {
  try {
    return JSON.parse(fs.readFileSync(缓存文件, "utf8"));
  } catch {
    return null;
  }
}

if (require.main === module) {
  if (process.argv.includes("--写")) {
    const 表 = 写缓存();
    const 坏 = 表.filter((x) => !["新鲜", "按计划停更"].includes(x.状态));
    console.log(`已写 ${缓存文件}；新鲜/按计划 ${表.length - 坏.length}/${表.length}；要补：${坏.map((x) => x.编号).join(" ") || "无"}`);
    process.exit(0);
  }
  const 表 = 查全部();
  for (const 项 of 表) console.log(`${String(项.编号).padStart(2)} ${项.状态.padEnd(5)} ${项.文.padEnd(10)} ${判据[项.编号].名}　${项.说明}`);
  const 坏 = 表.filter((x) => x.状态 !== "新鲜");
  console.log(`\n新鲜 ${表.length - 坏.length}/${表.length}；要补：${坏.map((x) => x.编号).join(" ") || "无"}`);
}

module.exports = { 查一项, 查全部, 写缓存, 读缓存, 文本, 判据, 九号停更原因 };
