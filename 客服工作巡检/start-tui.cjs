// Launcher for the 客服工作巡检·总看板 TUI (ASCII name so batch files / WMI command lines stay pure ASCII).
//
// 为什么不是直接 require 那个界面：WMI 拉起的进程没有控制台，TUI 拿不到 TTY 会立刻退出。
// 所以这里只负责「开一个真窗口」：优先 Windows Terminal（独立新窗口），没有 wt 就用最大化 cmd 控制台。
// 照电话漏接分析启动/起电话漏接分析.cjs 的做法：整条参数串传、标题/路径自己带引号
//（PowerShell 5.1 的 Start-Process -ArgumentList 数组会按空格拼串、不给元素加引号）。
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");

const 项目目录 = __dirname;
const 入口 = path.join(项目目录, "tui", "总巡检TUI.js");
const 标题 = "客服工作巡检·总看板";
const 节点 = process.execPath;

if (!fs.existsSync(入口)) {
  console.error(`[ERROR] 找不到 TUI 入口：${入口}`);
  process.exit(1);
}

function 有命令(命令) {
  const r = spawnSync("where", [命令], { encoding: "utf8" });
  return r.status === 0;
}

if (有命令("wt.exe")) {
  const 参数串 = `-w -1 -M --title "${标题}" -d "${项目目录}" "${节点}" "${入口}"`;
  const r = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-Command", `Start-Process -FilePath wt.exe -ArgumentList '${参数串}'`],
    { encoding: "utf8", env: { ...process.env, TEMP: path.join(项目目录, "runtime", "tmp"), TMP: path.join(项目目录, "runtime", "tmp") } },
  );
  if (r.status === 0) {
    console.log(`已用 Windows Terminal 起窗：${标题}`);
    process.exit(0);
  }
  console.error("[WARN] wt 起窗失败，改用普通控制台：", (r.stderr || "").slice(0, 200));
}

// 退回普通最大化控制台窗口（start 会等到窗口起来才返回）
const r = spawnSync(
  "powershell.exe",
  [
    "-NoProfile",
    "-Command",
    `Start-Process -FilePath "${节点}" -ArgumentList '"${入口}"' -WorkingDirectory '${项目目录}' -WindowStyle Maximized`,
  ],
  { encoding: "utf8" },
);
if (r.status === 0) {
  console.log(`已起窗（普通控制台）：${标题}`);
  process.exit(0);
}
console.error("[ERROR] 起窗失败：", (r.stderr || "").slice(0, 300));
process.exit(1);
