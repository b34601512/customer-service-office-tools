// 受控浏览器引擎（拉起 / 附着 / 关闭），按店铺 profile 隔离，不含任何业务判断。
//
// ⚠ 2026-09-30 收拢：**唯一出处**。原来 22/24/25/26 号各有一份逐字相同的 `src/engine/browser.js`（209 行 ×4），
//    改一次要改四处；现在都改成薄壳 `创建({ log, chromium })`（见各项目 `src/engine/browser.js`）。
//    1号 那份不同（126 行、另有 controlCenter 用法），用户口径：1号 不动，所以没并进来。
//
// 机制说明（踩坑换来的，别随手改）：
// 1) 一个店铺 = 一个 profile 目录 + 一个固定调试端口；窗口一旦开着就**附着复用**，不重启（登录态在 profile 里）。
// 2) 端口上那个 Chrome 必须真的是本店铺 profile，否则不接（避免接错店、错店读数）。
//    做法：不用 CDP 的 Browser.getBrowserCommandLine（它要求 --enable-automation，我们故意不带）；
//    比对放 PowerShell 里做只回 MATCH/NO（纯 ASCII），期望值经环境变量传，避开中文路径乱码与引号转义。
// 3) 附着到的浏览器 close() 只断引用、不关窗口（keepOpen 语义）。
//
// 用法（各项目薄壳里）：
//   const { 创建 } = require("<repo>/tools/浏览器引擎");
//   module.exports = 创建({ log, chromium: require("playwright-core").chromium });
// 说明：chromium 由调用方注入——playwright-core 装在各项目自己的 node_modules 里，根目录没有，
//       所以这里不做顶层 require，避免从根目录解析失败。
const fs = require("fs");
const net = require("net");
const path = require("path");
const { execFileSync, spawn } = require("child_process");

const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  path.join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe"),
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveBrowserPath() {
  for (const candidate of CHROME_CANDIDATES) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  throw new Error("未找到可用的浏览器，请先安装 Google Chrome 或 Microsoft Edge。");
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.once("listening", () => server.close(() => resolve(true)));
    server.listen(port, "127.0.0.1");
  });
}

async function probeDebugPort(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`);
    if (!res.ok) return null;
    return await res.json();
  } catch (error) {
    return null;
  }
}

function portUsesProfileDir(port, profileDir) {
  const script = [
    "$exp = $env:WO_EXPECT_DIR",
    "$hit = Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='msedge.exe'\" |",
    `  Where-Object { $_.CommandLine -match '--remote-debugging-port=${port}(\\s|$)' } |`,
    "  Where-Object { $_.CommandLine -match '--user-data-dir=\"?([^\"]+?)\"?(?:\\s|$)' -and $matches[1].TrimEnd([char]92) -ieq $exp.TrimEnd([char]92) } |",
    "  Select-Object -First 1",
    "if ($hit) { 'MATCH' } else { 'NO' }"
  ].join("\n");
  try {
    const out = execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script], {
      encoding: "utf8",
      timeout: 20000,
      windowsHide: true,
      env: { ...process.env, WO_EXPECT_DIR: String(profileDir) }
    });
    return String(out).trim() === "MATCH";
  } catch (error) {
    return false;
  }
}

async function acquireDebugPort(preferredPort, 占用检查 = isPortFree) {
  for (let offset = 0; offset < 20; offset += 1) {
    if (await 占用检查(preferredPort + offset)) return preferredPort + offset;
  }
  throw new Error(`调试端口 ${preferredPort} 起连续 20 个都被占用，无法拉起受控浏览器。`);
}

// 启动前先杀掉霸占本店铺 profile 的残留 Chrome（上次强退的孤儿/双开），否则新进程会并入旧实例、调试端口永远起不来。
function killChromeHoldingProfile(profileDir) {
  const needle = profileDir.replace(/'/g, "''");
  const script = `Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'chrome.exe' -and $_.CommandLine -like ('*--user-data-dir=' + '${needle}' + ' *') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
  try {
    execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script], { stdio: "ignore", timeout: 20000, windowsHide: true });
  } catch (error) {
    // 查杀失败不阻断，后面端口探测自然兜底
  }
}

// 构造「把指定调试端口对应的 Chrome/Edge 主窗口置前」的 PowerShell 脚本（纯函数，便于单测）。
// 为什么不用 page.bringToFront：那只切浏览器内部标签，窗口若被最小化/被别的程序盖住，人还是看不见验证码。
// 这里用 Win32 API（ShowWindowAsync/SetForegroundWindow/BringWindowToTop）操作真实前景窗口；
// 按命令行里的 --remote-debugging-port=<端口> 精确定位进程，不碰用户自己的浏览器。
function 构造置前脚本(port) {
  const 端口 = Number(port);
  if (!Number.isFinite(端口) || 端口 <= 0) return "";
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "Add-Type -TypeDefinition @'",
    "using System;",
    "using System.Runtime.InteropServices;",
    "public static class Win32Front {",
    "  [DllImport(\"user32.dll\")] public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);",
    "  [DllImport(\"user32.dll\")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);",
    "  [DllImport(\"user32.dll\")] public static extern bool SetForegroundWindow(IntPtr hWnd);",
    "  [DllImport(\"user32.dll\")] public static extern bool BringWindowToTop(IntPtr hWnd);",
    "  [DllImport(\"user32.dll\")] public static extern bool IsIconic(IntPtr hWnd);",
    "  [DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow();",
    "  [DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);",
    "  [DllImport(\"user32.dll\")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);",
    "  [DllImport(\"kernel32.dll\")] public static extern uint GetCurrentThreadId();",
    "  public static bool BringToFront(IntPtr hWnd) {",
    "    if (IsIconic(hWnd)) ShowWindow(hWnd, 9);",
    "    ShowWindowAsync(hWnd, 9);",
    "    BringWindowToTop(hWnd);",
    "    uint pid;",
    "    uint fgThread = GetWindowThreadProcessId(GetForegroundWindow(), out pid);",
    "    uint cur = GetCurrentThreadId();",
    "    bool attached = false;",
    "    if (fgThread != cur) attached = AttachThreadInput(fgThread, cur, true);",
    "    bool ok = SetForegroundWindow(hWnd);",
    "    if (attached) AttachThreadInput(fgThread, cur, false);",
    "    return ok;",
    "  }",
    "}",
    "'@",
    `$port = ${端口}`,
    "try {",
    "  $pids = @(Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='msedge.exe'\" | Where-Object { $_.CommandLine -match ('--remote-debugging-port=' + $port + '(\\s|$)') } | Select-Object -ExpandProperty ProcessId)",
    "  if (-not $pids -or $pids.Count -eq 0) { Write-Output 'NO'; exit 0 }",
    "  $procs = @(Get-Process -Name chrome,msedge -ErrorAction SilentlyContinue | Where-Object { $pids -contains $_.Id -and $_.MainWindowHandle -ne 0 })",
    "  if ($procs.Count -eq 0) { Write-Output 'NO'; exit 0 }",
    "  foreach ($p in $procs) { [void][Win32Front]::BringToFront($p.MainWindowHandle) }",
    "  Write-Output 'OK'",
    "} catch { Write-Output 'NO' }",
  ].join("\n");
}

// 把该店铺调试端口对应的浏览器主窗口带到真实 Windows 前台。失败返回 false，绝不抛错。
// 依赖可注入（依赖.执行）便于本地单测，不真起 PowerShell。
function 置前浏览器窗口(port, 依赖 = {}) {
  const 端口 = Number(port);
  if (!Number.isFinite(端口) || 端口 <= 0) return false;
  const 脚本 = 构造置前脚本(端口);
  if (!脚本) return false;
  const 执行 = 依赖.执行 || ((s, 选项) => execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", s], 选项));
  try {
    const 出 = 执行(脚本, { encoding: "utf8", timeout: 20000, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
    const 行 = String(出 || "").trim().split(/\r?\n/).filter(Boolean);
    return 行.length > 0 && 行[行.length - 1].trim() === "OK";
  } catch (error) {
    return false;
  }
}

// 取一张页面：优先复用已开的同域页，否则开新页；避免每次都堆新标签。
// 给了端口时顺手把真实窗口置前（复用/新建都置前）；不传端口保持老行为（兼容既有调用与单测）。
async function firstPage(context, targetUrl, port, 置前函数 = 置前浏览器窗口) {
  const 置前 = () => { if (port) { try { return 置前函数(port); } catch (error) { return false; } } return false; };
  const pages = context.pages().filter((page) => !page.isClosed());
  if (!targetUrl) {
    const page = pages[0] || await context.newPage();
    置前();
    return page;
  }
  const host = (() => { try { return new URL(targetUrl).host; } catch (error) { return ""; } })();
  const sameHost = pages.find((page) => { try { return new URL(page.url()).host === host && host; } catch (error) { return false; } });
  if (sameHost) {
    await sameHost.goto(targetUrl, { waitUntil: "domcontentloaded" }).catch(() => {});
    await sameHost.bringToFront().catch(() => {});
    置前();
    return sameHost;
  }
  const page = await context.newPage();
  await page.goto(targetUrl, { waitUntil: "domcontentloaded" }).catch(() => {});
  await page.bringToFront().catch(() => {});
  置前();
  return page;
}

/**
 * 造一份浏览器引擎（各项目薄壳的入口）。
 * @param {{log?: Function, chromium: object}} opts log=项目自己的日志函数；chromium=playwright-core 的 chromium（必传）
 */
function 创建({ log = () => {}, chromium } = {}) {
  if (!chromium) throw new Error("创建浏览器引擎需要传 chromium（require('playwright-core').chromium）");

  // 附着已开着、且用的正是本店铺 profile 的窗口。失败一律返 null，交给调用方决定（不在这里猜）。
  async function attachStoreBrowser({ profileDir, port, profileMatcherImpl }) {
    const info = await probeDebugPort(port);
    if (!info) return null;
    let browser = null;
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    } catch (error) {
      return null;
    }
    const context = browser.contexts()[0];
    if (!context) {
      await browser.close().catch(() => {});
      return null;
    }
    if (!(profileMatcherImpl || portUsesProfileDir)(port, profileDir)) {
      log("浏览器", "会话", "端口上不是本店铺 profile，不附着", `port=${port} profile=${path.basename(profileDir)}`);
      await browser.close().catch(() => {});
      return null;
    }
    log("浏览器", "会话", "已附着已有窗口（不重启、不动登录态）", `port=${port} profile=${path.basename(profileDir)}`);
    if (置前浏览器窗口(port)) log("浏览器", "窗口", "已置前到前台", `port=${port}`);
    return {
      browser,
      context,
      port,
      attached: true,
      async close() { /* 已有窗口不关：只断引用 */ },
      isClosed() { return false; }
    };
  }

  // 拉起带店铺 profile 的受控浏览器，返回 { browser, context, port, close }。
  // keepOpen=true（默认）：窗口一直留着，进程退出也不杀，下次靠端口附着复用。
  async function openStoreBrowser({ profileDir, targetUrl, debugPort, keepOpen = true }) {
    const attached = await attachStoreBrowser({ profileDir, port: debugPort });
    if (attached) {
      if (targetUrl) {
        const page = await firstPage(attached.context, targetUrl, port);
        attached.page = page;
      } else {
        置前浏览器窗口(port);
      }
      return attached;
    }
    fs.mkdirSync(profileDir, { recursive: true });
    killChromeHoldingProfile(profileDir);
    fs.rmSync(path.join(profileDir, "SingletonLock"), { force: true });
    const port = await acquireDebugPort(debugPort);
    const child = spawn(resolveBrowserPath(), [
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profileDir}`,
      "--no-first-run",
      "--disable-session-crashed-bubble",
      "--hide-crash-restore-bubble",
      "--start-maximized",
      "--new-window",
      targetUrl || "about:blank"
    ], { detached: true, stdio: "ignore" });
    child.unref();

    let ready = false;
    for (let waited = 0; waited < 30000; waited += 500) {
      if (await probeDebugPort(port)) { ready = true; break; }
      await sleep(500);
    }
    if (!ready) {
      try { process.kill(child.pid); } catch (error) { /* 已退出 */ }
      throw new Error("受控浏览器 30 秒内未就绪，无法建立调试连接。");
    }

    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
    const context = browser.contexts()[0];
    log("浏览器", "会话", "已拉起受控浏览器", `pid=${child.pid} port=${port} profile=${path.basename(profileDir)}`);
    const page = await firstPage(context, targetUrl, port);
    if (置前浏览器窗口(port)) log("浏览器", "窗口", "已置前到前台", `port=${port}`);
    return {
      browser,
      context,
      page,
      port,
      attached: false,
      async close() {
        if (keepOpen) {
          log("浏览器", "会话", "窗口保持打开（keepOpen 不关）", `port=${port}`);
          return;
        }
        await browser.close().catch(() => {});
        try { process.kill(child.pid); } catch (error) { /* 已退出 */ }
      },
      isClosed() { return false; }
    };
  }

  return {
    openStoreBrowser,
    attachStoreBrowser,
    probeDebugPort,
    isPortFree,
    resolveBrowserPath,
    portUsesProfileDir,
    firstPage,
    置前浏览器窗口,
    sleep
  };
}

module.exports = {
  创建,
  // 供测试/直接使用（不依赖 chromium 的部分）
  sleep,
  isPortFree,
  probeDebugPort,
  resolveBrowserPath,
  portUsesProfileDir,
  acquireDebugPort,
  firstPage,
  构造置前脚本,
  置前浏览器窗口
};
