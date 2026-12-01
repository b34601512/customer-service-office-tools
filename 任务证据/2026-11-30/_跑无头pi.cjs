"use strict";
const fs = require("fs");
const path = require("path");
const { spawn, execFileSync } = require("child_process");

const [, , cwd, taskFile, receiptFile, logBase, timeoutSecStr] = process.argv;
if (!cwd || !taskFile || !receiptFile || !logBase) {
  console.error("Usage: node _跑无头pi.cjs <cwd> <taskFile> <receiptFile> <logBase> [timeoutSec]");
  process.exit(2);
}

const timeoutMs = (Number(timeoutSecStr) || 480) * 1000;
const piCli = "C:\\Users\\b3460\\AppData\\Roaming\\npm\\node_modules\\@earendil-works\\pi-coding-agent\\dist\\bundle\\cli.js";
fs.mkdirSync(path.dirname(logBase), { recursive: true });
const outFd = fs.openSync(`${logBase}.jsonl`, "w");
const errFd = fs.openSync(`${logBase}.err`, "w");

const prompt = `请阅读并严格执行 ${taskFile} 中的全部任务，将真实运行证据和结论写入 ${receiptFile} 后退出。`;
const child = spawn(
  process.execPath,
  [piCli, "--mode", "json", "-p", "--no-session", "--model", "opencode-go/deepseek-v4.1-flash", "--thinking", "max", prompt],
  {
    cwd,
    stdio: ["ignore", outFd, errFd],
    windowsHide: true,
  }
);

console.log(`STARTED pid=${child.pid} timeout=${timeoutMs / 1000}s cwd=${cwd}`);
let timedOut = false;
const timer = setTimeout(() => {
  timedOut = true;
  console.error(`TIMEOUT after ${timeoutMs / 1000}s, killing pid=${child.pid}`);
  try {
    execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {}
}, timeoutMs);

child.on("close", (code) => {
  clearTimeout(timer);
  try { fs.closeSync(outFd); } catch {}
  try { fs.closeSync(errFd); } catch {}
  const exists = fs.existsSync(receiptFile);
  console.log(`${timedOut ? "TIMEOUT" : "DONE"} exit=${code} receiptExists=${exists}`);
  process.exit(timedOut ? 124 : (code ?? 1));
});
