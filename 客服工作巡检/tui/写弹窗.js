// 「写备注」弹窗：项级备注（总看板）和单据级备注（明细页）共用这一份。
//
// #911 老板原话：「这里的备注要按照后台售后服务单漏处理检查的备注（巡检总览首页好像本身就有这套引擎）
//   的同一套引擎，而不是打开记事本」。所以这里就是 22号 那套形状：字形光标 + 显示宽度折行 +
//   光标格反色 + 粘贴整段插入；不再起任何外部编辑器。
//
// 只做「编辑框」这一件事：怎么存、独立小窗往哪儿开，都由调用方用回调注入（数据真源留在各自的模块里）。
const path = require("node:path");

const 共享 = "D:/硅基公司/共享/工具/tui";
const { 着色底 } = require(path.join(共享, "ansi.js"));
const { 显示宽度, 截断 } = require(path.join(共享, "width.js"));
const 编辑 = require("./编辑");

// 编辑区固定这么多行，光标在哪就滚到哪（长备注不会把弹窗撑到屏幕外）
const 可见行数 = 6;

const 提示行们 = [
  "←→↑↓ 移光标　Home/End 行首尾　Backspace/Delete 删字",
  "Enter 保存　Esc 取消　全删空＝删除这条",
  "粘贴：右键或 Ctrl+V（多行也行）",
  "Ctrl+N 独立小窗（中文打不进时用）",
];

/**
 * 打开一个写备注弹窗的状态。
 * @param {{名:string, 标题?:string, 原文本?:string, 存:(正文:string)=>string, 小窗?:()=>string}} 选项
 *   存(正文) 返回落地后的提示语（存空＝删除这条，由调用方决定）；小窗() 返回提示语。
 * @returns 弹窗状态（调用方存到 app.弹窗 / app.单据写）
 */
function 开(选项) {
  const 缓冲 = String(选项.原文本 ?? "");
  return {
    种: "写",
    名: String(选项.名 ?? ""),
    标题: 选项.标题 || "写备注",
    缓冲,
    // 光标是「字形下标」，不是字符串下标（中文/emoji 不能被切成半个）
    光标: 编辑.字形们(缓冲).length,
    存: 选项.存,
    小窗: 选项.小窗,
  };
}

function 弹光标(弹) {
  const 字们 = 编辑.字形们(弹.缓冲);
  return Number.isInteger(弹.光标) ? Math.max(0, Math.min(弹.光标, 字们.length)) : 字们.length;
}

// 把一行拆成「光标前 / 光标下的字 / 光标后」，交给 弹窗.框段 只给光标格反色
function 光标行段(段, 列) {
  let 前 = "";
  let 中 = "";
  let 后 = "";
  let 宽 = 0;
  for (const 字 of 编辑.字形们(段)) {
    const 字宽 = 显示宽度(字);
    if (!中) {
      if (宽 + 字宽 > 列) {
        中 = 字;
        continue;
      }
      前 += 字;
      宽 += 字宽;
    } else {
      后 += 字;
    }
  }
  if (!中) 中 = " "; // 光标在行尾：用反色空格当光标格
  return { 段们: [前, 中, 后], 光标序: 1 };
}

/**
 * 按键：全部归编辑框。返回 { 关了?:boolean, 提示?:string }。
 * @param {string} 键 框架词（left/right/home/end/backspace/delete/up/down/enter/escape/ctrl-n/paste/单字）
 * @param {object} 弹 弹窗状态
 * @param {{内宽:number, 粘贴文本?:string}} 选项 内宽＝弹窗内容宽（↑↓ 与折行都按它算）
 */
function 处理键(键, 弹, 选项) {
  const 内宽 = Math.max(1, Math.floor(Number(选项 && 选项.内宽) || 1));
  const 插 = (文) => {
    const 新 = 编辑.插入文本(弹.缓冲, 弹光标(弹), 文);
    弹.缓冲 = 新.文本;
    弹.光标 = 新.光标;
  };
  if (键 === "escape") return { 关了: true, 提示: "已取消（没保存）" };
  if (键 === "enter") {
    try {
      return { 关了: true, 提示: 弹.存(弹.缓冲) };
    } catch (错) {
      // 存盘失败不关窗：老板写的字不能因为一次写盘失败就没了
      return { 关了: false, 提示: `没存上：${(错 && 错.message) || 错}` };
    }
  }
  if (键 === "ctrl-n") {
    if (typeof 弹.小窗 !== "function") return {};
    try {
      return { 关了: true, 提示: 弹.小窗() };
    } catch (错) {
      return { 关了: false, 提示: `开小窗失败：${(错 && 错.message) || 错}` };
    }
  }
  if (键 === "paste") {
    插(编辑.归一粘贴(选项 && 选项.粘贴文本));
    return {};
  }
  if (键 === "backspace") {
    const 新 = 编辑.删前(弹.缓冲, 弹光标(弹));
    弹.缓冲 = 新.文本;
    弹.光标 = 新.光标;
    return {};
  }
  if (键 === "delete") {
    const 新 = 编辑.删后(弹.缓冲, 弹光标(弹));
    弹.缓冲 = 新.文本;
    弹.光标 = 新.光标;
    return {};
  }
  if (键 === "left" || 键 === "right" || 键 === "home" || 键 === "end") {
    弹.光标 = 编辑.移动光标(弹.缓冲, 弹光标(弹), 键);
    return {};
  }
  if (键 === "up" || 键 === "down") {
    // 弹窗只有一行时 ↑↓ 没地方去，保持不动（上下移动 内部已兜底）
    弹.光标 = 编辑.上下移动(弹.缓冲, 弹光标(弹), 键, 内宽);
    return {};
  }
  // 单个可见字符＝直接插到光标处（中文在支持输入法的终端里也是这条路进来的）
  if (typeof 键 === "string" && [...键].length === 1 && 键 >= " " && 键 !== "\x7f") {
    插(键);
    return {};
  }
  return {};
}

/** 把写弹窗整个画进 窗（造弹窗 造的框）：标题 + 编辑区（光标反色）+ 按键说明 */
function 画(弹, 窗, 选项) {
  const 行数 = Math.max(1, Math.floor(Number(选项 && 选项.可见行) || 可见行数));
  const 渲染 = 编辑.渲染行们(弹.缓冲, 窗.内宽, 弹光标(弹));
  const 行们 = 渲染.行们;
  const 起 = Math.max(0, Math.min(渲染.光标行 - Math.floor(行数 / 2), 行们.length - 行数));
  for (let i = 0; i < 行数; i += 1) {
    const 项 = 行们[起 + i];
    if (!项) {
      窗.框("", "brightWhite");
    } else if (项.光标列 === null) {
      窗.框(项.段, "brightWhite");
    } else {
      const { 段们, 光标序 } = 光标行段(项.段, 项.光标列);
      窗.框段(段们, 光标序);
    }
  }
}

/** 画整个写备注弹窗（含框、标题、说明），调用方只管叠加 */
function 画整窗(弹, 窗, 选项) {
  窗.行们.push(着色底(窗.双("╔", "╦", "╗"), "brightCyan", "bgDark"));
  窗.框(截断(`${弹.标题} · ${弹.名}`, 窗.内宽), "brightWhite");
  窗.线("双");
  画(弹, 窗, 选项);
  窗.线("单");
  for (const 句 of 提示行们) 窗.框(句, "brightYellow");
  窗.完成();
  return 窗.行们;
}

module.exports = { 可见行数, 开, 弹光标, 光标行段, 处理键, 画, 画整窗 };
