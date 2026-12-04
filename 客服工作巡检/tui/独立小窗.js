// 独立小窗（Ctrl+N 后路）：用 `start` 开一个普通控制台窗口跑 备注输入窗.cjs。
//
// 为什么要单列一份：项级备注（总看板）和单据级备注（明细页）都要有这条后路，
//   起窗命令写两遍就是两套真源——以后改参数只改到这里。
// 为什么用 cmd start：TUI 在备用屏 raw mode 里，直接 spawn 一个 node 子进程会跟着本窗口被绑死；
//   start 开的是独立控制台窗口，输入法在普通窗口里正常（老板 2026-12-02 的原始需求）。
const path = require("node:path");
const { spawn } = require("node:child_process");

const 脚本 = path.join(__dirname, "备注输入窗.cjs");

function 起(参数们) {
  const 子 = spawn("cmd.exe", ["/c", "start", "", process.execPath, 脚本, ...参数们], {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
  });
  // 起窗失败只影响这一条后路，不能把看板一起带走（spawn 的错误是异步抛的，try/catch 接不到）
  子.on("error", () => {});
  子.unref();
  return 子;
}

/** 项级备注的小窗（记录/巡检/备注-YYYY-MM-DD.json） */
function 起项(编号, 项名) {
  起(["--项", String(编号), String(项名 || "")]);
  return `已开独立小窗：${项名 || "第 " + 编号 + " 项"}（写完回来看板按 r 刷新）`;
}

/** 单据级备注的小窗（记录/巡检/单据备注-YYYY-MM-DD.json，键 项编号|单号） */
function 起单(项编号, 单号, 项名) {
  起(["--单", String(项编号), String(单号), String(项名 || "")]);
  return `已开独立小窗：${单号}（写完回来按 r 刷新）`;
}

module.exports = { 起, 起项, 起单 };
