// 写备注 · 独立小窗（文曲星弹窗风格）
// 黎路遥 2026-12-02：「写备注我想要的效果是这样，不知道你有没有见过那种文曲星弹窗效果，就是那种感觉」
//
// ★ 为什么单开一个窗口（只是后路，不是主路）：看板跑在 raw mode（逐键捕获），
//   Windows 控制台在 raw mode 下输入法候选框可能不出现 → 中文打不出来。
//   这个脚本**不进 raw mode**，用普通行输入（readline），中文／标点／粘贴都正常。
//   主路是看板里的内联写备注弹窗（tui/写弹窗.js），中文打不进时才用 Ctrl+N 来这里。
//
// 参数（两种都只写一处真源——备注的数据格式在 备注.js / 单据备注.js 里）：
//   node 备注输入窗.cjs --项 <编号> <项名>        → 记录/巡检/备注-YYYY-MM-DD.json
//   node 备注输入窗.cjs --单 <项编号> <单号> <项名> → 记录/巡检/单据备注-YYYY-MM-DD.json（键 项编号|单号）
// 正文全删空再回车＝删掉这条（与内联弹窗同一口径）。
const path = require("node:path");
const readline = require("node:readline");

const 备注 = require(path.join(__dirname, "备注.js"));
const 单据备注 = require(path.join(__dirname, "单据备注.js"));

const 参 = process.argv.slice(2);
let 种 = "";
let 项编号 = "";
let 单号 = "";
let 项名 = "";
if (参[0] === "--单") {
  种 = "单";
  项编号 = 参[1] || "";
  单号 = 参[2] || "";
  项名 = 参.slice(3).join(" ");
} else if (参[0] === "--项") {
  种 = "项";
  项编号 = 参[1] || "";
  项名 = 参.slice(2).join(" ");
} else {
  console.error("用法：node 备注输入窗.cjs --项 <编号> <项名> | --单 <项编号> <单号> <项名>");
  process.exit(2);
}

const 抬头 = 种 === "单" ? `写单据备注 · ${单号}` : `写备注 · ${项名}`;

const 内宽 = 46;
const 双 = (左, 中, 右) => 左 + "═".repeat(内宽) + 右;
const 单 = (左, 中, 右) => 左 + "─".repeat(内宽) + 右;
const 宽 = (文本) =>
  [...文本].reduce((和, 字) => 和 + (/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(字) ? 2 : 1), 0);
const 青 = (s) => `\x1b[96m${s}\x1b[0m`;
const 白 = (s) => `\x1b[97m${s}\x1b[0m`;
const 黄 = (s) => `\x1b[93m${s}\x1b[0m`;
const 灰 = (s) => `\x1b[90m${s}\x1b[0m`;

function 画(输入) {
  const 行们 = [];
  行们.push("");
  行们.push("  " + 青(双("╔", "╦", "╗")));
  const 标题文 = ` ${抬头.slice(0, 20)}`;
  行们.push("  " + 青("║") + 白(标题文 + " ".repeat(Math.max(0, 内宽 - 宽(标题文)))) + 青("║"));
  if (种 === "单") {
    const 副 = ` 第 ${项编号} 项 · ${项名}`.slice(0, 30);
    行们.push("  " + 青("║") + 灰(副 + " ".repeat(Math.max(0, 内宽 - 宽(副)))) + 青("║"));
  }
  行们.push("  " + 青(双("╠", "╬", "╣")));
  行们.push("  " + 青("║") + " ".repeat(内宽) + 青("║"));
  const 显示 = "> " + 输入 + "\x1b[5m_\x1b[0m";
  行们.push("  " + 青("║") + 白(显示) + " ".repeat(Math.max(0, 内宽 - 2 - 宽("> " + 输入))) + 青("║"));
  行们.push("  " + 青("║") + " ".repeat(内宽) + 青("║"));
  行们.push("  " + 青(双("╠", "╬", "╣")));
  const 说明 = " 回车保存　Esc 取消　全删空=删除这条";
  行们.push("  " + 青("║") + 黄(说明) + " ".repeat(Math.max(0, 内宽 - 宽(说明))) + 青("║"));
  行们.push("  " + 青(双("╚", "╩", "╝")));
  行们.push("  " + 灰("（中文直接打，输入法候选框在普通窗口里正常）"));
  行们.push("");
  return 行们.join("\n");
}

process.stdout.write("\x1b[2J\x1b[H");
process.stdout.write(画(""));
process.title = 抬头;

// terminal 只在真终端里开：管道喂进来时开它会读不到内容（实测 echo | node 拿不到答案）
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });

rl.question("", (答案) => {
  const 净 = String(答案 || "").trim();
  const 保住 = 种 === "单" ? 单据备注.设(项编号, 单号, 净) : 备注.设(项编号, 净);
  process.stdout.write("\x1b[2J\x1b[H");
  process.stdout.write("\n  " + 青(双("╔", "╦", "╗")) + "\n");
  const 话 = 保住 ? ` 存好了：${保住}` : " 已清空这条备注";
  const 补 = " ".repeat(Math.max(0, 内宽 - 2 - 宽(话)));
  process.stdout.write("  " + 青("║") + 白(话) + 补 + 青("║") + "\n");
  process.stdout.write("  " + 青(双("╚", "╩", "╝")) + "\n");
  process.stdout.write("\n  " + 灰("窗口 3 秒后自动关闭，回看板按 r 刷新") + "\n\n");
  setTimeout(() => {
    rl.close();
    process.exit(0);
  }, 3000);
});
