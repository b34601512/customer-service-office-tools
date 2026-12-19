// RF测试C：1)空串信息(时刻/命令行取不到)->查询失败(两登记口径) 2)守时正向:正确Ticks到点杀树[超时];Ticks不符不杀无[超时]
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const 这里 = __dirname;

// --- 空串副本: 查进程恒回 {存在:true,启动时刻:"",命令行:""} ---
const 空目录 = path.join(这里, "空信息副本");
const 空状态 = path.join(空目录, ".state", "子代理");
fs.mkdirSync(空状态, { recursive: true });
let 源 = fs.readFileSync("D:/硅基公司/共享/子代理/子代理.cjs", "utf8");
源 = 源.replace("function 查进程(pid) {\n", "function 查进程(pid) {\n  return { 存在: true, 启动时刻: \"\", 命令行: \"\" }; // RF测试注入空信息(仅副本)\n");
const 空副本 = path.join(空目录, "子代理.cjs");
fs.writeFileSync(空副本, 源, "utf8");

// --- 真源副本(与生产逐字相同, 测试A已证哈希一致; 这里重拷保险) ---
const 真目录 = path.join(这里, "真源副本");
fs.mkdirSync(path.join(真目录, ".state", "子代理"), { recursive: true });
fs.copyFileSync("D:/硅基公司/共享/子代理/子代理.cjs", path.join(真目录, "子代理.cjs"));
const 真副本 = path.join(真目录, "子代理.cjs");
const 真状态 = path.join(真目录, ".state", "子代理");

function 查ticks(pid) {
  const ps = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $p=Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" -ErrorAction SilentlyContinue; if($p){ @{pid=$p.ProcessId; ticks=[string]$p.CreationDate.Ticks; cmd=[string]$p.CommandLine} | ConvertTo-Json -Compress }`;
  return JSON.parse(String(execFileSync("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8", timeout: 15000, windowsHide: true })).trim());
}
function 杀(pid) { try { execFileSync("taskkill", ["/F", "/PID", String(pid)], { stdio: "ignore", windowsHide: true }); } catch {} }
function 跑同步(副本, ...args) {
  try { return { code: 0, out: execFileSync(process.execPath, [副本, ...args], { encoding: "utf8", timeout: 60000, windowsHide: true }) }; }
  catch (e) { return { code: e.status ?? -1, out: String(e.stdout || "") + String(e.stderr || "") }; }
}
function 写档(状态目录, id, pid, extra) {
  const 日志 = path.join(状态目录, id + ".log");
  fs.writeFileSync(日志, id + "日志行\n", "utf8");
  fs.writeFileSync(path.join(状态目录, id + ".json"), JSON.stringify({
    id, pid, 名: "RF测试" + id, 任务: "RF测试C任务头-" + id, 目录: "D:/桌面/木婉清",
    模型: "opencode-go/deepseek-v4.1-flash:medium", 超时秒: 420, 起于: "2026-12-11 12:00:00",
    日志, 参数: [], 命令行特征任务头: "RF测试C任务头-" + id, ...extra,
  }, null, 1), "utf8");
  return 日志;
}

(async () => {
  const dummy1 = spawn(process.execPath, ["-e", "setTimeout(()=>{},180000)"], { stdio: "ignore", windowsHide: true });
  const dummy2 = spawn(process.execPath, ["-e", "setTimeout(()=>{},180000)"], { stdio: "ignore", windowsHide: true });
  console.log("dummy1 pid=" + dummy1.pid + " dummy2 pid=" + dummy2.pid);
  try {
    await sleep(800);
    // 1) 空串两口径
    写档(空状态, "rf-empty-ticks", dummy1.pid, { 进程启动时刻: "639000000000000000" });
    写档(空状态, "rf-empty-old", dummy1.pid, {});
    for (const id of ["rf-empty-ticks", "rf-empty-old"]) {
      const r = 跑同步(空副本, "--收", id);
      console.log(`--- 空信息副本 --收 ${id} EXIT=${r.code} ---`); console.log(r.out.trim());
    }
    // 2) 守时正向: 正确Ticks -> 到点杀树写[超时]
    const t1 = 查ticks(dummy1.pid), t2 = 查ticks(dummy2.pid);
    const 日志1 = 写档(真状态, "rf-watch-ok", dummy1.pid, { 进程启动时刻: String(t1.ticks) });
    const 日志2 = 写档(真状态, "rf-watch-bad", dummy2.pid, { 进程启动时刻: "1111111111111111111" });
    spawn(process.execPath, [真副本, "--守时", String(dummy1.pid), "1", 日志1, String(t1.ticks)], { stdio: "ignore", windowsHide: true });
    spawn(process.execPath, [真副本, "--守时", String(dummy2.pid), "1", 日志2, "1111111111111111111"], { stdio: "ignore", windowsHide: true });
    await sleep(6000);
    console.log("--- rf-watch-ok.log (正确Ticks, 期望[超时]且dummy1被杀) ---");
    console.log(fs.readFileSync(日志1, "utf8").trim());
    try { process.kill(dummy1.pid, 0); console.log("dummy1仍存活(FAIL)"); } catch { console.log("dummy1已不存在(期望:已被taskkill)"); }
    console.log("--- rf-watch-bad.log (Ticks不符, 期望无[超时]且dummy2存活) ---");
    console.log(fs.readFileSync(日志2, "utf8").trim());
    try { process.kill(dummy2.pid, 0); console.log("dummy2仍存活=" + dummy2.pid + " (未误杀复用者成立)"); } catch { console.log("dummy2已不存在(FAIL)"); }
  } finally {
    杀(dummy1.pid); 杀(dummy2.pid);
  }
})();
