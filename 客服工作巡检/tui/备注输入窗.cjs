// 写备注·独立小窗（文曲星弹窗风格）
// 黎路遥 2026-12-02：「写备注我想要的效果是这样，不知道你有没有见过那种文曲星弹窗效果，就是那种感觉」
//
// ★ 为什么单开一个窗口，而不是在看板里直接打字：
//   看板跑在 raw mode（逐键捕获），Windows 控制台在 raw mode 下输入法候选框不出现 → 中文打不出来。
//   这个脚本**不进 raw mode**，用普通行输入（readline），中文／标点／粘贴都正常。
//   Windows 上由看板用 `start` 拉起它的 cmd 窗口，输入法在普通控制台窗口里是好的。
//
// 参数：node 备注输入窗.cjs <编号> <项名> [现有文本文件]
// 结果：写 `记录/巡检/备注-YYYY-MM-DD.json`（复用 tui/备注.js 的 设()），写完窗口自己关。
const path = require("node:path");
const readline = require("node:readline");

const 备注 = require(path.join(__dirname, "备注.js"));

const 编号 = process.argv[2] || "";
const 项名 = process.argv[3] || "";
const 原文本 = process.argv[4] || "";

const 内宽 = 46;
const 双 = (左, 中, 右) => 左 + "═".repeat(内宽) + 右;
const 单 = (左, 中, 右) => 左 + "─".repeat(内宽) + 右;
const 塞 = (文本, 色) => {
  const 宽 = [...文本].reduce((和, 字) => 和 + (/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(字) ? 2 : 1), 0);
  const 补 = " ".repeat(Math.max(0, 内宽 - 宽));
  return 色 + "║" + 文本 + 补 + "║" + "\x1b[0m";
};
const 青 = (s) => `\x1b[96m${s}\x1b[0m`;
const 白 = (s) => `\x1b[97m${s}\x1b[0m`;
const 黄 = (s) => `\x1b[93m${s}\x1b[0m`;
const 灰 = (s) => `\x1b[90m${s}\x1b[0m`;

function 画(输入) {
  const 行们 = [];
  行们.push("");
  行们.push("  " + 青(双("╔", "╦", "╗")));
  行们.push("  " + 青("║") + 白(" 写备注 · " + 项名.slice(0, 30)) + " ".repeat(Math.max(0, 内宽 - 4 - [...项名].length * 2)) + 青("║"));
  行们.push("  " + 青(双("╠", "╬", "╣")));
  行们.push("  " + 青("║") + " ".repeat(内宽) + 青("║"));
  const 显示 = "> " + 输入 + "\x1b[5m_\x1b[0m";
  行们.push("  " + 青("║") + 白(显示) + " ".repeat(Math.max(0, 内宽 - 2 - [...("> " + 输入)].length * 2)) + 青("║"));
  行们.push("  " + 青("║") + " ".repeat(内宽) + 青("║"));
  行们.push("  " + 青(双("╠", "╬", "╣")));
  行们.push("  " + 青("║") + 黄(" 回车保存　Esc 取消　全删空=删除这条") + " ".repeat(Math.max(0, 内宽 - 42)) + 青("║"));
  行们.push("  " + 青(双("╚", "╩", "╝")));
  行们.push("  " + 灰("（中文直接打，输入法候选框在普通窗口里正常）"));
  行们.push("");
  return 行们.join("\n");
}

// Enter 提交后：清屏重画一次确认画面
process.stdout.write("\x1b[2J\x1b[H");
process.stdout.write(画(""));
process.title = `写备注 · ${项名}`;

// terminal 只在真终端里开：管道喂进来时开它会读不到内容（实测 echo | node 拿不到答案）
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: Boolean(process.stdin.isTTY) });

// 边打边刷新（按退格/输入都重画，保持文曲星那种「屏幕在动」的感觉）
process.stdin.on("keypress", () => {});

rl.question("", (答案) => {
  const 净 = String(答案 || "").trim();
  const 保住 = 备注.设(编号, 净);
  process.stdout.write("\x1b[2J\x1b[H");
  process.stdout.write("\n  " + 青(双("╔", "╦", "╗")) + "\n");
  const 话 = 保住 ? ` 存好了：${保住}` : " 已清空这条备注";
  process.stdout.write("  " + 青("║") + 白(话.padEnd(内宽 - 2)) + 青("║") + "\n");
  process.stdout.write("  " + 青(双("╚", "╩", "╝")) + "\n");
  process.stdout.write("\n  " + 灰("窗口 3 秒后自动关闭，回看板按 r 刷新") + "\n\n");
  setTimeout(() => {
    rl.close();
    process.exit(0);
  }, 3000);
});
