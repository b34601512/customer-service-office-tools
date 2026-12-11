#!/usr/bin/env node
"use strict";
/**
 * 起别人的 TUI —— 只走这里，一条命令。
 *
 * 为什么有这个文件（2026-11-25 黎路遥：「如何避免后续继续这样胡搞瞎搞」）：
 *   那天的实际经过：好好的发票 TUI 已经在跑，我嫌它开在一个标签里，就手拼 wt 参数重起；
 *   bash→node→powershell 一路转义，反斜杠被吃掉，`-d` 变成 "D:\桌面\木婉清\硅基公司员工.发票专员…"，
 *   wt 报 0x8007010b，窗没开；我又反复试了三次，还先把在跑的进程杀了。
 *   三条教训写进这个工具，让「错」跑不起来：
 *     ① 起 TUI 一律用**人家自己的启动脚本**（.bat / .cjs），本文件只负责按正确方式调它，绝不自己拼 wt 参数；
 *     ② 起之前先看**在不在跑**：在跑就报 pid 并停手，不重复起、不杀；
 *     ③ 起完要**自证**：等几秒确认进程真出现了，报 pid；没出现就把启动脚本的原样输出打出来。
 *
 * 用法：
 *   node 工具/起TUI.cjs --看           # 列表 + 现在在不在跑
 *   node 工具/起TUI.cjs --查 客服超时督办        # 只说这一条现在什么状态（多进程要分开说缺哪半）
 *   node 工具/起TUI.cjs --查 客服超时督办 --json # 同上，给 进度.js 读的结构化结果
 *   node 工具/起TUI.cjs 发票           # 起（已在跑则只报 pid，不动）
 *   node 工具/起TUI.cjs 电话漏接分析 --强制      # 明知在跑也要再起一扇（极少用；不杀旧的）
 *
 * 一条要多个进程同时在跑才算「在跑」：配置写 `认进程全部`（数组），有它就以它为准；
 * 旧的单串 `认进程` 继续给别的条目用。缺了哪半必须点名，绝不拿「TUI 在」冒充「整体在跑」。
 *
 * 退出码：0＝已在跑或起成功；1＝没认出来／起失败。
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const 配置路径 = path.join(__dirname, "起TUI.json");
const 配置 = JSON.parse(fs.readFileSync(配置路径, "utf8"));

function 跑(cmd, args, opts) {
  return spawnSync(cmd, args, { encoding: "utf8", timeout: 60000, ...opts });
}

/**
 * 命令行/认进程串统一口径：反斜杠换成正斜杠、转小写。
 * 为什么加（2026-12-05 W51）：实际进程是 `node src\main.js run`，配置里写的是
 * `src/main.js run`；PowerShell 的 -like 不认斜杠方向，后台明明在跑也会被判「没在跑」。
 * 巡检单.cjs 早就是这么比的（规整），起TUI 这边漏了。
 */
function 规整(s) {
  return String(s || "").replace(/\\/g, "/").toLowerCase();
}

function 找进程(特征, 进程名) {
  // 为什么加「进程名」：2026-12-04 实测，5号 的认进程串是 `cli.py`，
  // 而子代理（node.exe）任务正文里写了「python.exe cli.py」，被命令行 like 一口吞下，
  // `--看` 就报「5号 在跑 pid=51436」——实际一个 python 都没有，收尾会把窗口漏起。
  // 认窗口必须「进程名 + 命令行」两样都对；进程名可从配置写，不写就维持旧行为。
  // 2026-12-04 18:5x 又撞一次：派给子代理的任务书正文里写了 `tui/总巡检TUI.js`，
  // 子代理自己的 pi 进程命令行就带着这串 → 「总看板在跑 pid=65192」是假的，真 TUI 已被杀。
  // 所以排除「代理类进程」：命令行带 pi-coding-agent 或 --print 的一律不算窗口进程。
  const 名条件 = 进程名
    ? ` -and $_.Name -eq '${进程名}'`
    : "";
  const 要 = 规整(特征).replace(/'/g, "''");
  const ps = 跑("powershell.exe", [
    "-NoProfile",
    "-Command",
    `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $f='${要}'; Get-CimInstance Win32_Process | Where-Object { $cl=''; try { $cl=[string]$_.CommandLine } catch {}; $cl -and $cl.Replace([char]92,'/').ToLower().Contains($f)${名条件} -and $_.Name -notlike 'bash*' -and $_.Name -notlike 'powershell*' -and $_.Name -notlike 'cmd.exe' -and $cl -notlike '*pi-coding-agent*' -and $cl -notlike '*--print*' } | Select-Object ProcessId,Name`,
  ]);
  const 行 = (ps.stdout || "").split("\n").map((x) => x.trim()).filter((x) => /^\d/.test(x));
  return 行.map((x) => {
    const [pid, name] = x.split(/\s+/);
    return { pid: Number(pid), name };
  });
}

/**
 * 用可见顶层窗口标题找窗口（进程命令行认不出目标时的兜底）。
 * 为什么加：5号 TUI 的命令行只有 `python.exe cli.py`，不带目录名——2026-11-26
 * 实测「--看」报没在跑、起完也报没等到，其实窗口早就开在任务栏了。
 * 中文标题走环境变量传（不拼进 -Command，免得被代码页吃掉）。
 */
function 找窗口(标题) {
  if (!标题) return [];
  const ps1 = [
    '[Console]::OutputEncoding=[Text.Encoding]::UTF8',
    'Add-Type @\'\nusing System;using System.Text;using System.Runtime.InteropServices;\npublic class WTW {\n [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr l);\n [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);\n [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);\n public delegate bool EnumWindowsProc(IntPtr h, IntPtr l);\n public static System.Collections.Generic.List<string> All(){\n  var r=new System.Collections.Generic.List<string>();\n  EnumWindows((h,l)=>{ if(IsWindowVisible(h)){ var sb=new StringBuilder(300); GetWindowText(h,sb,300); if(sb.Length>0) r.Add(sb.ToString()); } return true; },IntPtr.Zero);\n  return r; }\n}\n\'@',
    '$t=$env:WT_TITLE',
    'if(-not $t){ exit 0 }',
    '[WTW]::All() | Where-Object { $_ -like "*$t*" } | ForEach-Object { $_ }',
  ].join("\n");
  const 临时 = path.join(os.tmpdir(), `起TUI-找窗口-${process.pid}.ps1`);
  try {
    fs.writeFileSync(临时, "\uFEFF" + ps1, "utf8");
    const ps = 跑("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", 临时], {
      env: { ...process.env, WT_TITLE: 标题 },
    });
    return (ps.stdout || "").split("\n").map((s) => s.trim()).filter(Boolean);
  } finally {
    try { fs.unlinkSync(临时); } catch {}
  }
}

/** 这一条要认哪些进程串：`认进程全部` 优先（多段都要在），否则退回旧的单串 `认进程`。 */
function 认串们(e) {
  const 全 = Array.isArray(e.认进程全部) ? e.认进程全部.filter(Boolean) : [];
  return 全.length ? 全 : e.认进程 ? [e.认进程] : [];
}

/** 每段的人话名字（不写就用进程串本身，别让界面露出机器串） */
function 段名(e, 特征) {
  return (e.段名 && e.段名[特征]) || 特征;
}

/** 缺这一段时人必须做什么；写了就代表「程序不能替人做」 */
function 段动作(e, 特征) {
  return (e.缺段动作 && e.缺段动作[特征]) || "";
}

/** 缺这一段时「客服主管待办」列该写的短话（12 格内） */
function 段待办(e, 特征) {
  return (e.缺段待办 && e.缺段待办[特征]) || "";
}

/**
 * 在不在跑。单进程条目维持旧口径（命令行或窗口命中即算在跑，防重复开）；
 * 多进程条目（`认进程全部`）必须每一段都命中才算「全在」——窗口只出现在单进程兜底，
 * 因为一扇窗只能证明其中一扇，不能替另一段（比如后台督办）作证。
 */
function 查活(e, 探 = { 找进程, 找窗口 }) {
  const 串们 = 认串们(e);
  const 段们 = 串们.map((特征) => {
    const 命中 = 探.找进程(特征, e.进程名);
    return {
      特征,
      名: 段名(e, 特征),
      在: 命中.length > 0,
      pid: 命中.map((x) => x.pid),
      动作: 段动作(e, 特征),
      待办: 段待办(e, 特征),
    };
  });
  const 多段 = 段们.length > 1;
  const 窗口 = 多段 ? [] : 探.找窗口(e.窗口标题);
  const 全在 = 段们.length > 0 && 段们.every((x) => x.在);
  const 缺 = 段们.filter((x) => !x.在);
  const 半 = 多段 && !全在 && 段们.some((x) => x.在);
  const 说明 = 全在
    ? 段们.map((x) => (多段 ? `${x.名} ` : "") + (x.pid.length ? `pid=${x.pid.join(",")}` : "在")).join("、")
    : 多段
      ? [
          ...段们.filter((x) => x.在).map((x) => `${x.名} pid=${x.pid.join(",")}`),
          ...缺.map((x) => `缺 ${x.名}`),
        ].join("；")
      : 窗口.length
        ? `窗口「${e.窗口标题}」在`
        : "";
  return { 活: 全在 || (!多段 && 窗口.length > 0), 全在, 半, 段们, 缺, 说明, 窗口 };
}

function 找条目(词) {
  const 全部 = 配置.条目;
  if (!词) return null;
  return 全部.find((e) => (e.叫法 || []).some((a) => a === 词)) || 全部.find((e) => (e.叫法 || []).some((a) => 词.includes(a) || a.includes(词))) || null;
}

function 打印表() {
  console.log("可以起的窗口（配置在 工具/起TUI.json）：");
  for (const e of 配置.条目) {
    const 查 = 查活(e);
    const 状态 = 查.全在
      ? `在跑 ${查.说明}`
      : 查.半
        ? `只起一半（${查.缺.map((x) => `${x.名}没在跑`).join("、")}）`
        : 查.活
          ? `在跑 ${查.说明}`
          : "没在跑";
    console.log(`  · ${e.叫法[0]}　${状态}　标题「${e.窗口标题}」　启动脚本 ${e.启动.文件}`);
  }
}

/** 状态话：`--查` 和 `--起` 共用同一份，避免两处各说一套。 */
function 在跑话(e, 查) {
  const 叫 = e.叫法[0];
  if (查.全在) {
    const 段文 = 查.段们
      .map((x) => `${x.名}${x.pid.length ? ` pid=${x.pid.join(",")}` : ""}`)
      .join("、");
    const 都在 = 查.段们.length > 1 ? `（${查.段们.map((x) => x.名).join("+")} 都在）` : "";
    return `已经在跑，不动它：${叫} ${段文}${都在}　标题「${e.窗口标题}」`;
  }
  if (查.半) {
    const 在们 = 查.段们
      .filter((x) => x.在)
      .map((x) => `${x.名} 在（pid ${x.pid.join(",")}）`)
      .join("，");
    const 缺们 = 查.缺.map((x) => `${x.名}没在跑`).join("、");
    const 动作们 = 查.缺.map((x) => x.动作).filter(Boolean);
    const 动作 = 动作们.length ? ` → ${动作们.join("；")}` : "";
    const 别按 = 动作们.length ? "（程序不能替你按，会重复开一套督办）" : "";
    return `${叫} 只起了一半：${在们}，${缺们}${动作}${别按}`;
  }
  if (查.活) return `已经在跑，不动它：${叫}（窗口「${e.窗口标题}」在）`;
  return `${叫} 没在跑`;
}

/**
 * 起：通过 WMI Win32_Process.Create 脱离父进程 Job Object 拉起，
 * 避免调用方命令行（如 AGY run_command / 子进程）退出时被 Windows 连带杀掉整棵窗口树。
 * 中文路径一律走环境变量 + 带 BOM 的临时 .ps1，不往 -Command 拼引号。
 */
function 起(e) {
  const 目录 = e.工作目录;
  const 命令行 = e.启动.方式 === "bat"
    ? `cmd.exe /c "${e.启动.文件}"`
    : `"${process.execPath}" "${e.启动.文件}"`;
  const ps1 = [
    "[Console]::OutputEncoding=[Text.Encoding]::UTF8",
    "$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $env:TUI_CMD; CurrentDirectory = $env:TUI_CWD }",
    'Write-Output ("WMI_RC=" + $r.ReturnValue + " PID=" + $r.ProcessId)',
    "if ($r.ReturnValue -ne 0) { exit 1 }",
  ].join("\n");
  const 临时 = path.join(os.tmpdir(), `起TUI-拉起-${process.pid}.ps1`);
  try {
    fs.writeFileSync(临时, "\uFEFF" + ps1, "utf8");
    const r = 跑("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", 临时], {
      env: { ...process.env, TUI_CMD: 命令行, TUI_CWD: 目录 },
    });
    return { 码: r.status, 输出: ((r.stdout || "") + (r.stderr || "")).trim() };
  } finally {
    try { fs.unlinkSync(临时); } catch {}
  }
}

function 主() {
  const 参数 = process.argv.slice(2);
  if (!参数.length || 参数.includes("--看") || 参数.includes("-l")) {
    打印表();
    return 0;
  }
  const 词 = 参数.find((a) => !a.startsWith("-"));
  const 条目 = 找条目(词);
  if (!条目) {
    console.error(`没认出来「${词}」，先看 --看 里有哪些叫法。`);
    return 1;
  }

  // --查：只报状态，不起窗。给 进度.js 和人工排查共用；--json 是结构化结果。
  if (参数.includes("--查")) {
    const 查 = 查活(条目);
    if (参数.includes("--json")) {
      console.log(
        JSON.stringify({
          叫法: 条目.叫法[0],
          窗口标题: 条目.窗口标题,
          全在: 查.全在,
          半: 查.半,
          活: 查.活,
          说明: 查.说明,
          段: 查.段们,
        }),
      );
    } else {
      console.log(在跑话(条目, 查));
    }
    return 查.活 ? 0 : 1;
  }

  const 已活 = 查活(条目);
  if (!参数.includes("--强制")) {
    // 全部都在 / 单进程窗口兜底：照旧不动它
    if (已活.全在 || (已活.活 && !已活.半)) {
      console.log(在跑话(条目, 已活));
      console.log("（要看就在那个窗/标签里看；不要杀、不要重起——重起不会更清楚，只会多一扇。）");
      return 0;
    }
    // 多进程只起一部分，而缺的那段必须人去按：点名缺哪半，绝不代按后台督办
    if (已活.半 && 已活.缺.some((x) => x.动作)) {
      console.log(在跑话(条目, 已活));
      return 0;
    }
    // 缺的那段是启动脚本自己负责的（例如只有后台在、TUI 没开）：继续往下起 TUI
  }
  // ── 开窗闸：新开一扇 TUI 也算开窗，要过闸（2026-11-26 13:2x 他令：没允许只跑子代理）──
  // 自己干活的活丢弃；这扇是他点名要看的常驻界面（5号/发票），在 开窗闸.json 的免口令名单里。
  const 闸 = 跑(process.execPath, [path.join(__dirname, "开窗闸.cjs"), "--用", "--用途", `${条目.叫法[0]} TUI`]);
  const 闸出 = `${闸.stdout || ""}${闸.stderr || ""}`.trim();
  if (闸.status !== 0) {
    console.error(闸出);
    console.error("✗ 没起窗。要起就让他给口令，或者这事改走子代理（无窗口）。");
    return 1;
  }
  console.log(闸出.split("\n")[0] || "已过闸");
  console.log(`起：${条目.叫法[0]}　脚本 ${条目.启动.文件}`);
  const 结果 = 起(条目);
  if (结果.输出) console.log("启动脚本原样输出：\n" + 结果.输出.split("\n").slice(-6).join("\n"));
  // 自证：等最多 20 秒，看进程真出现
  for (let i = 0; i < 10; i++) {
    跑("powershell.exe", ["-NoProfile", "-Command", "Start-Sleep -Milliseconds 2000"]);
    const 查 = 查活(条目);
    if (查.活) {
      console.log(`起好了：${查.说明}　标题「${条目.窗口标题}」`);
      // TUI 起来不等于 1号 整体在跑：还缺哪半必须当场说，别让下一个人再被「在跑」骗一次
      const 缺有动作 = 查.缺.filter((x) => x.动作);
      if (!查.全在 && 缺有动作.length) {
        console.log(
          `但${缺有动作.map((x) => `${x.名}没在跑`).join("、")} → ${缺有动作.map((x) => x.动作).join("；")}（程序不能替你按，会重复开一套督办）`,
        );
      }
      return 0;
    }
  }
  console.error("没等到进程出现——启动脚本可能报错了。把上面原样输出贴给对应负责人，不要自己手拼 wt 参数。");
  return 1;
}

if (require.main === module) process.exit(主());

module.exports = { 认串们, 段名, 段动作, 段待办, 查活, 在跑话, 打印表, 规整, 找条目 };
