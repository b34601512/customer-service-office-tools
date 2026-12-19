// RF测试A：真代码副本 + 长驻dummy进程，验正确Ticks(在跑)/Ticks不符(已停)/旧登记命令行不符(已停)
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const 这里 = __dirname;
const 副本目录 = path.join(这里, "真源副本");
fs.mkdirSync(path.join(副本目录, ".state", "子代理"), { recursive: true });
const 副本 = path.join(副本目录, "子代理.cjs");
fs.copyFileSync("D:/硅基公司/共享/子代理/子代理.cjs", 副本);
console.log("副本sha256校验(脚本内另一进程回显在外层):", 副本);

const dummy = spawn(process.execPath, ["-e", "setTimeout(()=>{},180000)"], { stdio: "ignore", windowsHide: true });
console.log("dummy pid=" + dummy.pid);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function 查ticks(pid) {
  const ps = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; $p=Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" -ErrorAction SilentlyContinue; if($p){ @{pid=$p.ProcessId; ticks=[string]$p.CreationDate.Ticks; cmd=[string]$p.CommandLine} | ConvertTo-Json -Compress }`;
  const 出 = execFileSync("powershell", ["-NoProfile", "-Command", ps], { encoding: "utf8", timeout: 15000, windowsHide: true });
  return JSON.parse(String(出).trim());
}
function 跑(...args) {
  try {
    const 出 = execFileSync(process.execPath, [副本, ...args], { encoding: "utf8", timeout: 60000, windowsHide: true });
    return { code: 0, out: 出 };
  } catch (e) { return { code: e.status ?? -1, out: String(e.stdout || "") + String(e.stderr || "") }; }
}
function 写档(id, extra) {
  const 状态目录 = path.join(副本目录, ".state", "子代理");
  const 档 = {
    id, pid: dummy.pid, 名: "RF测试" + id, 任务: "RF三态测试任务头-" + id,
    目录: "D:/桌面/木婉清", 模型: "opencode-go/deepseek-v4.1-flash:medium", 超时秒: 420,
    起于: "2026-12-11 12:00:00", 日志: path.join(状态目录, id + ".log"),
    参数: [], 命令行特征任务头: "RF三态测试任务头-" + id, ...extra,
  };
  fs.writeFileSync(path.join(状态目录, id + ".log"), "dummy日志行\n", "utf8");
  fs.writeFileSync(path.join(状态目录, id + ".json"), JSON.stringify(档, null, 1), "utf8");
  return 档;
}

(async () => {
  try {
    await sleep(800);
    const 真 = 查ticks(dummy.pid);
    console.log("dummy真实ticks=" + 真.ticks + " cmd=" + String(真.cmd).slice(0, 80));
    写档("rf-ok", { 进程启动时刻: String(真.ticks) });
    写档("rf-badticks", { 进程启动时刻: "1111111111111111111" });
    写档("rf-oldbad", {}); // 无Ticks走旧登记: dummy命令行无--print/无任务头 -> 身份不符已停
    for (const id of ["rf-ok", "rf-badticks", "rf-oldbad"]) {
      const r = 跑("--收", id);
      console.log(`--- --收 ${id} EXIT=${r.code} ---`);
      console.log(r.out.trim());
    }
    const 列 = 跑("--列");
    console.log(`--- --列 EXIT=${列.code} (只摘rf行) ---`);
    console.log(列.out.split(/\r?\n/).filter((l) => l.includes("rf-")).join("\n"));
    const 等坏 = 跑("--等", "rf-badticks");
    console.log(`--- --等 rf-badticks EXIT=${等坏.code} ---`);
    console.log(等坏.out.trim());
    try { process.kill(dummy.pid, 0); console.log("dummy仍存活=" + dummy.pid + " (未误杀复用者)"); } catch { console.log("dummy已不存在"); }
  } finally {
    try { dummy.kill(); } catch {}
    // Windows上kill()不够稳，兜底taskkill仅本dummy pid
    try { execFileSync("taskkill", ["/F", "/PID", String(dummy.pid)], { stdio: "ignore", windowsHide: true }); } catch {}
  }
})();
