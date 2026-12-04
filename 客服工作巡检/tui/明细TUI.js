// 通用「单项明细 TUI」——巡检清单里每一项都要有能点开的明细画面（黎路遥 2026-12-02 14:1x）
//
// 为什么要做成通用组件：ERP/补差/改单/交接表 这四项都没有自己的 TUI，只有一份 runtime json。
//   给每项复制一份 TUI 代码，改一次要改四处，半年后必然不一致。
//   所以明细页只写这一份，各项目目录里放 3 行薄封装（tui/明细.js）调这里，传自己那份数据源。
//
// 数据真源：各专项跑批自己落的 runtime json。这里不重算、不猜、不补——
//   今天没落文件就照实说「今天还没生成」，绝不拿昨天的冒充今天。
const fs = require("node:fs");
const path = require("node:path");

const 共享 = "D:/硅基公司/共享/工具/tui";
const { TUI应用 } = require(path.join(共享, "tuiApp.js"));
const { 着色 } = require(path.join(共享, "ansi.js"));
const { 显示宽度, 截断 } = require(path.join(共享, "width.js"));

const 线 = { 横: "─", 竖: "│", 上左: "┌", 上中: "┬", 上右: "┐", 左中: "├", 中: "┼", 右中: "┤", 下左: "└", 下中: "┴", 下右: "┘" };

function 空格(对齐, 补) {
  if (补 <= 0) return { 左: 0, 右: 0 };
  const 左 = 对齐 === "right" ? 补 : 对齐 === "center" ? Math.floor(补 / 2) : 0;
  return { 左, 右: 补 - 左 };
}

/** 一格里不截断就补到宽度；超宽按列宽截断（表格线才不会歪） */
function 格(值, 宽, 对齐 = "left") {
  const 原 = String(值 ?? "").replace(/\s+/g, " ").trim();
  const 文 = 显示宽度(原) > 宽 ? 截断(原, 宽) : 原;
  const { 左, 右 } = 空格(对齐, 宽 - 显示宽度(文));
  return " ".repeat(左) + 文 + " ".repeat(右);
}

function 横线(列宽们, 左, 中, 右) {
  return 左 + 列宽们.map((w) => 线.横.repeat(w + 2)).join(中) + 右;
}

function 表格行(列宽们, 单元们) {
  return 线.竖 + 单元们.map((c, i) => " " + 格(c.文 ?? c, 列宽们[i], c.对齐) + " ").join(线.竖) + 线.竖;
}

/** 按窗口宽度重算列宽：先按定义宽，超了就按比例削（不低于 6） */
function 算列宽(定义们, 总宽) {
  const 可用 = Math.max(30, 总宽 - 2) - (定义们.length + 1) - 定义们.length * 2;
  const 合计 = 定义们.reduce((s, x) => s + x, 0);
  if (合计 <= 可用) {
    // 有富余就全给最后一列，让右边框贴到窗口右边（否则表格只占半屏，看着像没画完）
    const 宽们 = 定义们.slice();
    宽们[宽们.length - 1] += 可用 - 合计;
    return 宽们;
  }
  const 比 = 可用 / 合计;
  return 定义们.map((w) => Math.max(6, Math.floor(w * 比)));
}

function 造明细页(配置) {
  const { 标题, 取数据, 群通知 } = 配置;
  return {
    key: "明细",
    title: "明细",
    render(app) {
      const 数 = 取数据();
      if (!数 || !数.列头 || !数.列头.length) {
        return ["", "  " + 着色(标题, "brightWhite"), "", "  " + 着色(数 && 数.说明 ? 数.说明 : "没有明细数据", "brightYellow")];
      }
      const 定义 = 数.列头.map((h) => h.宽 || 10);
      const 列宽们 = 算列宽(定义, app.columns);
      const 行 = [];
      行.push("");
      行.push("  " + 着色(标题, "brightWhite") + 着色(`　${数.行们.length} 行`, "white"));
      if (数.文件) {
        行.push("  " + 着色(`源：${数.文件}${数.时间 ? "　" + 数.时间.toLocaleString("sv-SE") : ""}`, "white"));
      } else {
        行.push("");
      }
      if (数.来源注) {
        // issue #898：表/读表通道不写出来，离线测试数据会被当成在线结果看。
        行.push("  " + 着色(`数据口径　${数.来源注}`, 数.来源警告 ? "brightYellow" : "white"));
      }
      let 通知文案 = "";
      let 通知好 = false;
      if (typeof 群通知 === "function") {
        // 老板 2026-12-02 14:5x：「改单表 2 单，页面上没看到群里通知售前处理」
        // 通知记录只认发消息台账（退出码 0 才算发成功），没发就直说没发。
        try {
          // 把明细本身传进去：文案要拿「本轮几行 + 数据时间」判这条通知是不是上一轮的（#898）。
          const 得 = 群通知(数);
          通知文案 = 得 && 得.文 ? 得.文 : "";
          通知好 = Boolean(得 && 得.好);
        } catch (错) {
          通知文案 = "群通知状态读不到：" + ((错 && 错.message) || 错);
        }
        if (通知文案) {
          // 0 行时这条只是“上一轮通知过”的交代，不需要红字报警。
          const 色 = 数.行们.length === 0 ? "white" : 通知好 ? "brightGreen" : "brightRed";
          行.push("  " + 着色("群通知　" + 通知文案, 色));
        }
      }
      行.push("  " + 横线(列宽们, 线.上左, 线.上中, 线.上右));
      行.push("  " + 表格行(列宽们, 数.列头.map((h) => ({ 文: h.文, 对齐: h.对齐 || "left" }))));
      行.push("  " + 横线(列宽们, 线.左中, 线.中, 线.右中));

      // 表头 + 尾部都占高度，可视行数按实际行算，不然底部“为什么空”会被裁掉。
      const 头行数 = 行.length;
      const 尾行数 = 2 + (数.说明 ? 1 : 0);
      const 可视 = Math.max(3, app.contentHeight - 头行数 - 尾行数);
      const 选中 = Math.min(app.选中 || 0, Math.max(0, 数.行们.length - 1));
      let 起 = 0;
      if (数.行们.length > 可视) {
        起 = Math.max(0, Math.min(选中 - Math.floor(可视 / 2), 数.行们.length - 可视));
      }
      for (let i = 起; i < Math.min(数.行们.length, 起 + 可视); i += 1) {
        const 行文 = "  " + 表格行(列宽们, 数.行们[i]);
        // 选中行：先纯文铺满到窗口宽，再整行反色——带颜色的单元直接反色会被段内 ANSI 重置打碎
        if (i === 选中) 行.push(着色(行文 + " ".repeat(Math.max(0, app.columns - 1 - 显示宽度(行文))), "reverse"));
        else 行.push(行文);
      }
      行.push("  " + 横线(列宽们, 线.下左, 线.下中, 线.下右));
      if (数.说明) 行.push("  " + 着色(数.说明, "brightYellow"));
      if (数.行们.length > 可视) 行.push("  " + 着色(`第 ${起 + 1}~${Math.min(数.行们.length, 起 + 可视)} 行 / 共 ${数.行们.length} 行`, "white"));
      行.push("  " + 着色("↑↓ 选行　PgUp/PgDn 翻页　r 重读　Esc/q 返回", "white"));
      return 行;
    },
    handleKey(键, app) {
      const 数 = 取数据();
      const 总 = 数 && 数.行们 ? 数.行们.length : 0;
      const 步 = Math.max(3, app.contentHeight - 7);
      if (键 === "up" || 键 === "down") {
        const 下 = (app.选中 || 0) + (键 === "down" ? 1 : -1);
        app.选中 = Math.max(0, Math.min(Math.max(0, 总 - 1), 下));
        app.requestRender();
        return true;
      }
      if (键 === "pageup" || 键 === "pagedown") {
        const 下 = (app.选中 || 0) + (键 === "pagedown" ? 步 : -步);
        app.选中 = Math.max(0, Math.min(Math.max(0, 总 - 1), 下));
        app.requestRender();
        return true;
      }
      if (键 === "r") {
        app.选中 = 0;
        app.requestRender();
        return true;
      }
      return false;
    },
  };
}

/** 起一个独立的明细 TUI 窗口（各项目 tui/明细.js 调这个） */
function 起明细TUI(配置) {
  const app = new TUI应用({
    title: 配置.标题,
    pages: [造明细页(配置)],
    onExit: () => process.exit(0),
  });
  app.选中 = 0;
  app.start();
  return app;
}

/** 读目录里今天最新的、文件名带今天日期的 json（两种日期写法都认） */
function 今日json(目录, 前缀正则) {
  let 名们;
  try {
    名们 = fs.readdirSync(目录);
  } catch {
    return null;
  }
  const d = new Date();
  const 紧凑 = d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
  const 横线 = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const 命中 = 名们.filter((n) => 前缀正则.test(n) && (n.includes(紧凑) || n.includes(横线))).sort();
  if (!命中.length) return null;
  const 路径 = path.join(目录, 命中[命中.length - 1]);
  try {
    return { 路径, 文件: 命中[命中.length - 1], 数据: JSON.parse(fs.readFileSync(路径, "utf8")), 时间: fs.statSync(路径).mtime };
  } catch {
    return null;
  }
}

module.exports = { 起明细TUI, 造明细页, 今日json, 算列宽, 格 };
