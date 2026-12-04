#!/usr/bin/env node
/**
 * 给 issue 发/改评论的唯一入口。
 *
 * 为什么要有这个（2026-12-04 两次踩坑）：
 *   我直接用 `gh issue comment --body "…"` 时，正文里的反引号被 bash 当成命令替换，
 *   结果评论缺段、还在终端里执行了半行命令（#955 和 #953 各一次）。
 *   这里一律走「文件 → execFileSync 参数数组」，不过 shell，反引号/中文/换行都安全。
 *
 * 用法：
 *   node 工具/批注.cjs --单 953 --正文文件 记录/x.md            # 木婉清仓（默认）
 *   node 工具/批注.cjs --单 953 --正文文件 x.md --仓库 硅基公司
 *   node 工具/批注.cjs --单 953 --改 7401352179 --正文文件 x.md  # 改已有评论
 *   node 工具/批注.cjs --单 953 --正文文件 x.md --干              # 只打印将要做什么
 */
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const 仓库表 = {
  木婉清: "b34601512/customer-service-office-tools",
  硅基公司: "c34601512-cpu/silicon-company",
};

function 参数(argv) {
  const o = { 仓库: "木婉清" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--干") { o.干 = true; continue; }
    const k = a.replace(/^--/, "");
    if (["单", "正文文件", "仓库", "改"].includes(k)) o[k] = argv[++i];
  }
  return o;
}

function 主() {
  const o = 参数(process.argv.slice(2));
  if (!o.单) throw new Error("缺 --单 <编号>");
  if (!o.正文文件) throw new Error("缺 --正文文件 <路径>（正文一律走文件，不许写在命令行里）");
  const 仓 = 仓库表[o.仓库];
  if (!仓) throw new Error(`--仓库 只认 ${Object.keys(仓库表).join("/")}，收到 ${o.仓库}`);

  const 文件 = path.resolve(o.正文文件);
  const 正文 = fs.readFileSync(文件, "utf8");
  if (!正文.trim()) throw new Error(`正文文件是空的：${文件}`);
  // 口令永远不写进本文件（#954）：拿本机密码文件里的真口令做比对，本机没有就跳过这道检查。
  // 为什么不用正则写死一串数字：写死＝口令散落一份到会入库的代码里，正是 #954 要清的东西。
  const { 读密码 } = require("./危险操作确认.cjs");
  const 真口令 = String(读密码() || "").trim();
  if (真口令 && 正文.includes(真口令)) throw new Error("正文里出现确认口令，拒绝发送（口令不许进 issue）");

  const 动作 = o.改 ? `改评论 ${o.改}` : "发新评论";
  if (o.干) {
    console.log(`[干] ${仓} #${o.单} ${动作}，正文 ${正文.length} 字节，来自 ${文件}`);
    return;
  }

  let 输出;
  if (o.改) {
    输出 = execFileSync(
      "gh",
      ["api", "-X", "PATCH", `repos/${仓}/issues/comments/${o.改}`, "-f", `body=${正文}`],
      { encoding: "utf8", timeout: 90000 },
    ).trim();
  } else {
    输出 = execFileSync(
      "gh",
      ["issue", "comment", String(o.单), "--repo", 仓, "--body-file", 文件],
      { encoding: "utf8", timeout: 90000 },
    ).trim();
  }
  const 链 = 输出.split("\n").find((l) => l.startsWith("http")) || 输出;
  console.log(`✓ ${仓} #${o.单} ${动作}：${链}`);
}

if (require.main === module) {
  try {
    主();
  } catch (e) {
    console.error(`✗ ${e.message}`);
    process.exit(1);
  }
}
