// 弹窗骨架：宽度＝终端 80%（至少 60）｜水平垂直居中｜双线边框｜实色底 bgDark｜
//   自动折行（按显示宽度，中文算 2）｜底层整屏 Dim｜右侧＋底部 1 格深黑阴影（悬浮感）。
//
// 从 tui/总巡检TUI.js 搬到这里（#911）：总看板和明细页（单据备注）现在共用同一套弹窗引擎，
//   再留两份 造弹窗/叠加弹窗 就是两套真源，改一处漏一处。
// 折行仍在 tui/文本.js（唯一真源），这里只转出去给弹窗用。
const path = require("node:path");

const 共享 = "D:/硅基公司/共享/工具/tui";
const { 着色, 着色底 } = require(path.join(共享, "ansi.js"));
const { 显示宽度 } = require(path.join(共享, "width.js"));
const { 折行 } = require("./文本");

const 弹窗宽比 = 0.8;

// 画一个符合 #872 规格的弹窗框，正文由 框()/塞()/框段() 一行行喂进去
function 造弹窗(app宽) {
  const 总宽 = Math.max(60, Math.floor(app宽 * 弹窗宽比));
  const 内宽 = 总宽 - 4; // 左右边框 1 + 内边距 1
  const 行们 = [];
  const 双 = (左, 中, 右) => 左 + "═".repeat(内宽 + 2) + 右;
  const 单 = (左, 中, 右) => 左 + "─".repeat(内宽 + 2) + 右;
  // 一行框内内容：║ + 空格(padding) + 正文补齐 + 空格(padding) + ║
  const 框行 = (正文, 色) => {
    const 补齐 = Math.max(0, 内宽 - 显示宽度(正文));
    return (
      着色底("║", "brightCyan", "bgDark") +
      着色底(" ", "brightWhite", "bgDark") +
      着色底(正文, 色 || "brightWhite", "bgDark") +
      着色底(" ".repeat(补齐), "brightWhite", "bgDark") +
      着色底(" ", "brightWhite", "bgDark") +
      着色底("║", "brightCyan", "bgDark")
    );
  };
  return {
    内宽,
    行们,
    双,
    单,
    框行,
    框: (文, 色) => 行们.push(框行(文, 色)),
    // 行内光标（备注编辑）：光标格单独反色，其余照常铺 bgDark；
    //   不能把反色套在 框行 里（内层 reset 会把底色一起打断），必须按段拼。
    框段: (段们, 光标序) => {
      const 原文 = 段们.join("");
      const 补齐 = Math.max(0, 内宽 - 显示宽度(原文));
      const 内 = 段们
        .map((段, 序) =>
          序 === 光标序
            ? `\x1b[7m\x1b[48;5;17m\x1b[97m${段 || " "}\x1b[0m`
            : 着色底(段, "brightWhite", "bgDark"),
        )
        .join("");
      行们.push(
        着色底("║", "brightCyan", "bgDark") +
          着色底(" ", "brightWhite", "bgDark") +
          内 +
          着色底(" ".repeat(补齐), "brightWhite", "bgDark") +
          着色底(" ", "brightWhite", "bgDark") +
          着色底("║", "brightCyan", "bgDark"),
      );
    },
    塞: (文, 色) => {
      // 自动折行：一段长文拆成多行，每行都不超内宽（#872 硬要求）
      for (const 段 of 折行(文, 内宽)) 行们.push(框行(段, 色));
    },
    线: (型) => 行们.push(着色底(型 === "双" ? 双("╠", "╬", "╣") : 单("╟", "┼", "╢"), "brightCyan", "bgDark")),
    完成: () => 行们.push(着色底(双("╚", "╩", "╝"), "brightCyan", "bgDark")),
  };
}

// 叠加到主界面：底层整屏 Dim + 弹窗居中 + 右侧/底部 1 格纯黑阴影（悬浮感）
function 叠加弹窗(底层们, 弹窗们, 总宽) {
  if (!弹窗们 || !弹窗们.length) return 底层们;
  const 底 = 底层们.map((行) => 着色(行, "dim"));
  const 起 = Math.max(0, Math.floor((底.length - 弹窗们.length - 1) / 2)); // -1 给底部阴影留位
  const 弹宽 = Math.max(...弹窗们.map((行) => 显示宽度(行)));
  const 左 = Math.max(0, Math.floor((总宽 - 弹宽) / 2));
  // issue #877（黎路遥截图 + Gemini 分析）三个视觉 bug：
  //   a) 弹窗左侧的定位空格之前跟正文一起上了深蓝底色 → 深蓝从左铺到屏幕最左。
  //      定位空格必须**不带底色**，底色只填在边框内部。
  //   b) 阴影原来是 48;5;250（亮灰），在深色主题上看着像白边，不是阴影。改纯深黑 232。
  //   c) 底部阴影原来从弹窗左边界开始画；对齐到「左边框 +1」，才不会在左下角拖一条尾巴。
  const 影 = (s) => `\x1b[48;5;232m${s}\x1b[0m`;
  const 结果 = 底.slice();
  for (let i = 0; i < 弹窗们.length; i += 1) {
    const 位 = 起 + i;
    if (位 >= 结果.length) 结果.push("");
    结果[位] = " ".repeat(左) + 着色(弹窗们[i], "bgDark") + 影(" ");
  }
  const 影位 = 起 + 弹窗们.length;
  if (影位 < 结果.length + 1) 结果[影位] = " ".repeat(左 + 1) + 影(" ".repeat(Math.max(0, Math.min(总宽 - 左 - 1, 弹宽))));
  return 结果;
}

module.exports = { 弹窗宽比, 折行, 造弹窗, 叠加弹窗 };
