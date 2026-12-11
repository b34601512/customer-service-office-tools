#!/usr/bin/env node
/**
 * 子代理薄壳（兼容旧命令形）——真源在共享版，本文件仅兼容旧命令形，勿在此加逻辑。
 *
 * 真源唯一：D:/硅基公司/共享/子代理/子代理.cjs（2026-12-11 V3-7 双真源收敛）。
 * 本文件保留只是因为全公司大量命令仍以 `node 工具/子代理.cjs --起/--等/--列` 形式调用
 * （今日 Monitor 唤醒链即用，如 bash -c "node 工具/子代理.cjs --等 <id>"），删之断链。
 *
 * 转发形：spawn 数组形参（无 shell），同 argv 原样透传；stdio inherit（--等 长阻塞、输出直达
 * 调用方管道）；退出码透传（子进程被信号终止时本进程同信号重抛）。
 * 收敛前旧台账（工具/.state/子代理）的只读兜底读取在共享版里，不在此复制逻辑。
 * 新代码请直调共享版：node "D:/硅基公司/共享/子代理/子代理.cjs" --起 … / --等 <id> / --列。
 */
const { spawn } = require("node:child_process");

const 真源 = "D:/硅基公司/共享/子代理/子代理.cjs";
const 子 = spawn(process.execPath, [真源, ...process.argv.slice(2)], {
  stdio: "inherit",
  windowsHide: true,
});
子.on("error", (e) => {
  console.error(`✗ 薄壳转发共享版失败（${真源}）：${e.message}`);
  process.exit(1);
});
子.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
