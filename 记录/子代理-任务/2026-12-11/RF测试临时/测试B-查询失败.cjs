// RF测试B：假失败副本（临时改副本的查进程/查进程们走必败通道回null，生产文件一字未动此注入）
// 验：列标「判活查询失败」、等遇查询失败不退出、守时每10秒复核至多6次仍失败留痕「判活查询失败未杀」且不杀dummy
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const 这里 = __dirname;
const 副本目录 = path.join(这里, "假失败副本");
const 状态目录 = path.join(副本目录, ".state", "子代理");
fs.mkdirSync(状态目录, { recursive: true });
let 源 = fs.readFileSync("D:/硅基公司/共享/子代理/子代理.cjs", "utf8");
if (!源.includes("function 查进程(pid) {\n")) throw new Error("注入点1没找到");
if (!源.includes("function 查进程们(pids) {\n")) throw new Error("注入点2没找到");
源 = 源.replace("function 查进程(pid) {\n", "function 查进程(pid) {\n  return null; // RF测试注入必败通道(仅副本)\n");
源 = 源.replace("function 查进程们(pids) {\n", "function 查进程们(pids) {\n  return null; // RF测试注入必败通道(仅副本)\n");
const 副本 = path.join(副本目录, "子代理.cjs");
fs.writeFileSync(副本, 源, "utf8");
console.log("假失败副本已生成(仅副本注入return null):", 副本);

const dummy = spawn(process.execPath, ["-e", "setTimeout(()=>{},300000)"], { stdio: "ignore", windowsHide: true });
console.log("dummy pid=" + dummy.pid);
function 查ticks(pid) {
  const ps = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $p=Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" -ErrorAction SilentlyContinue; if($p){ @{pid=$p.ProcessId; ticks=[string]$p.CreationDate.Ticks; cmd=[string]$p.CommandLine} | ConvertTo-Json -Compress }`;
  return JSON.parse(String(execFileSync("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8", timeout: 15000, windowsHide: true })).trim());
}
function 跑同步(...args) {
  try { return { code: 0, out: execFileSync(process.execPath, [副本, ...args], { encoding: "utf8", timeout: 90000, windowsHide: true }) }; }
  catch (e) { return { code: e.status ?? -1, out: String(e.stdout || "") + String(e.stderr || "") }; }
}
function 杀(pid) { try { execFileSync("taskkill", ["/F", "/PID", String(pid)], { stdio: "ignore", windowsHide: true }); } catch {} }

(async () => {
  let 等子 = null;
  try {
    await sleep(800);
    const 真 = 查ticks(dummy.pid);
    console.log("dummy真实ticks=" + 真.ticks);
    const 日志 = path.join(状态目录, "rf-fail.log");
    fs.writeFileSync(日志, "假失败测试日志行\n", "utf8");
    fs.writeFileSync(path.join(状态目录, "rf-fail.json"), JSON.stringify({
      id: "rf-fail", pid: dummy.pid, 名: "RF测试rf-fail", 任务: "RF查询失败测试任务头",
      目录: "D:/桌面/木婉清", 模型: "opencode-go/deepseek-v4.1-flash:medium", 超时秒: 1,
      起于: "2026-12-11 12:00:00", 日志, 参数: [], 进程启动时刻: String(真.ticks),
      命令行特征任务头: "RF查询失败测试任务头",
    }, null, 1), "utf8");

    const 收 = 跑同步("--收", "rf-fail");
    console.log(`--- 假副本 --收 rf-fail EXIT=${收.code} ---`); console.log(收.out.trim());

    const 列 = 跑同步("--列");
    console.log(`--- 假副本 --列 EXIT=${列.code} (只摘rf行) ---`);
    console.log(列.out.split(/\r?\n/).filter((l) => l.includes("rf-fail")).join("\n"));

    // --等: 观察12秒应不退出且打一行等待提示
    console.log("--- 假副本 --等 rf-fail 观察12秒 ---");
    等子 = spawn(process.execPath, [副本, "--等", "rf-fail"], { encoding: "utf8", windowsHide: true });
    let 等出 = ""; let 等已退 = false;
    等子.stdout.on("data", (d) => { 等出 += d; });
    等子.stderr.on("data", (d) => { 等出 += d; });
    等子.on("exit", () => { 等已退 = true; });
    await sleep(12000);
    console.log("观察12秒后 --等 已退出=" + 等已退 + "(期望false) pid=" + 等子.pid);
    console.log("观察期输出原文:\n" + 等出.trim());
    if (等子.pid) 杀(等子.pid);
    await sleep(500);
    等子 = null;

    // --守时: 超时1秒到点, 查询失败每10秒复核至多6次(约61秒)后留痕不杀
    console.log("--- 假副本 --守时 到点查询失败复核(至多6次x10秒) 开始 " + new Date().toLocaleString("sv-SE") + " ---");
    const t0 = Date.now();
    const 守子 = spawn(process.execPath, [副本, "--守时", String(dummy.pid), "1", 日志, String(真.ticks)], { stdio: "ignore", windowsHide: true });
    console.log("守时进程 pid=" + 守子.pid);
    let 留痕 = "";
    for (let 秒 = 0; 秒 < 100; 秒++) {
      await sleep(1000);
      try { 留痕 = fs.readFileSync(日志, "utf8"); } catch {}
      if (留痕.includes("[判活查询失败未杀]")) break;
    }
    const 用时 = Math.round((Date.now() - t0) / 1000);
    console.log("留痕出现时距守时启动约 " + 用时 + " 秒(期望约61秒=1秒到点+6次x10秒复核)");
    console.log("--- rf-fail.log 全文 ---"); console.log(留痕.trim());
    try { process.kill(dummy.pid, 0); console.log("dummy仍存活=" + dummy.pid + " (查询失败未杀成立)"); }
    catch { console.log("dummy已不存在(FAIL:不应被杀)"); }
    try { 守子.kill(); } catch {}
  } finally {
    if (等子 && 等子.pid) 杀(等子.pid);
    杀(dummy.pid);
    try { dummy.kill(); } catch {}
  }
})();
