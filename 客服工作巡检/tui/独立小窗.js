// 独立小窗（Ctrl+N 后路）：开一个普通控制台窗口跑 备注输入窗.cjs。
//
// 为什么单列一份：项级备注（总看板）和单据级备注（明细页）都要有这条后路，
//   起窗命令写两遍就是两套真源——以后改参数只改到这里。
//
// ★ 2026-12-05 修第二层：总看板跑在 Windows Terminal 里（父进程 WindowsTerminal.exe），
//   原来用 `cmd /c start` 起子窗，进程起来了但窗口是隐藏的（MainWindowHandle=0），
//   老板按 Ctrl+N 看不到任何东西，以为没反应。现在优先用 `wt.exe -w -1` 开一个**新的 WT 窗口**，
//   可见、输入法正常；没有 wt 才退回 `cmd start`（普通控制台项目仍走这条）。
//   22号 的 TUI 多数在普通控制台里跑，所以它的同一套后路一直看得见——这也是
//   「为什么只有一个地方能写中文」的另一半根因（第一半是 Ctrl+N 没翻译，已修）。
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

const 脚本 = path.join(__dirname, "备注输入窗.cjs");
const 项目目录 = path.resolve(__dirname, "..");

function 有wt() {
  try {
    return spawnSync("where", ["wt.exe"], { encoding: "utf8", timeout: 2000 }).status === 0;
  } catch {
    return false;
  }
}

function 起cmd(参数们) {
  const 子 = spawn("cmd.exe", ["/c", "start", "", process.execPath, 脚本, ...参数们], {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  子.on("error", () => {});
  子.unref();
  return 子;
}

function 起(参数们, 标题) {
  if (有wt()) {
    const 子 = spawn(
      "wt.exe",
      ["-w", "-1", "-M", "--title", 标题, "-d", 项目目录, process.execPath, 脚本, ...参数们],
      { detached: true, stdio: "ignore" },
    );
    子.on("error", () => 起cmd(参数们));
    子.unref();
    return 子;
  }
  return 起cmd(参数们);
}

/** 项级备注的小窗（记录/巡检/备注-YYYY-MM-DD.json） */
function 起项(编号, 项名) {
  const 标题 = `写备注 · ${项名 || "第 " + 编号 + " 项"}`;
  起(["--项", String(编号), String(项名 || "")], 标题);
  return `已开独立小窗：${项名 || "第 " + 编号 + " 项"}（写完回来看板按 r 刷新）`;
}

/** 单据级备注的小窗（记录/巡检/单据备注-YYYY-MM-DD.json，键 项编号|单号） */
function 起单(项编号, 单号, 项名) {
  const 标题 = `写备注 · ${单号}`;
  起(["--单", String(项编号), String(单号), String(项名 || "")], 标题);
  return `已开独立小窗：${单号}（写完回来按 r 刷新）`;
}

module.exports = { 起, 起项, 起单 };
