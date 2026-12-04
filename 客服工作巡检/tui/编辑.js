// 备注的行内编辑器（纯计算，不碰终端、不碰文件）。
//
// 为什么要有这份：老板 2026-12-04（#911）「这里的备注要按照后台售后服务单漏处理检查的备注
//   （巡检总览首页好像本身就有这套引擎）的同一套引擎，而不是打开记事本」。
//   22号 那套在 tui/编辑缓冲.js，这里**照它的形状**实现一份（同一组函数名：字形们/移动光标/
//   插入文本/删前/删后/布局/光标位置/上下移动/渲染行们），便于以后两边对照。
//   为什么不 require 22号：22号 只依赖全公司共享框架，我们也不反向依赖别人的专项目录。
//
// 两个坑（跟 22号 同一份教训）：
//   ① 中文/emoji 是「字形」不是字节：光标和删除必须按 Intl.Segmenter 的字形走，
//      按 JS 字符串下标会切出半个代理对（乱码），按码点也会把 👨‍👩‍👧 这类 ZWJ 表情切碎。
//   ② 渲染不能按「字数」对齐：中文/emoji 显示宽 2，必须用共享 width.js 的显示宽度折行/定位。
const path = require("node:path");

const 共享 = "D:/硅基公司/共享/工具/tui";
const { 显示宽度 } = require(path.join(共享, "width.js"));

const 分段器 = new Intl.Segmenter("zh-CN", { granularity: "grapheme" });

// 字 = 一个完整字形（中文一个字、emoji 一个整体、\n 也算一个）
function 字形们(文本) {
  return Array.from(分段器.segment(String(文本 ?? "")), (项) => 项.segment);
}

function 规整(光标, 字们) {
  const 数 = Number.isInteger(光标) ? 光标 : 字们.length;
  return Math.max(0, Math.min(数, 字们.length));
}

// 左右/Home/End 移动；返回新的光标（字形下标）
function 移动光标(文本, 光标, 按键) {
  const 字们 = 字形们(文本);
  const 当前 = 规整(光标, 字们);
  if (按键 === "left") return Math.max(0, 当前 - 1);
  if (按键 === "right") return Math.min(字们.length, 当前 + 1);
  if (按键 === "home") return 0;
  if (按键 === "end") return 字们.length;
  return 当前;
}

// 在光标处插入一段文本，光标落在插入内容之后
function 插入文本(文本, 光标, 插入) {
  const 字们 = 字形们(文本);
  const 当前 = 规整(光标, 字们);
  const 插入字们 = 字形们(插入);
  return {
    文本: [...字们.slice(0, 当前), ...插入字们, ...字们.slice(当前)].join(""),
    光标: 当前 + 插入字们.length,
  };
}

// Backspace：删光标前一个字；光标不动（已经在最前就什么都不做）
function 删前(文本, 光标) {
  const 字们 = 字形们(文本);
  const 当前 = 规整(光标, 字们);
  if (当前 <= 0) return { 文本: 字们.join(""), 光标: 0 };
  return {
    文本: [...字们.slice(0, 当前 - 1), ...字们.slice(当前)].join(""),
    光标: 当前 - 1,
  };
}

// Delete：删光标处那个字；光标不动
function 删后(文本, 光标) {
  const 字们 = 字形们(文本);
  const 当前 = 规整(光标, 字们);
  if (当前 >= 字们.length) return { 文本: 字们.join(""), 光标: 当前 };
  return {
    文本: [...字们.slice(0, 当前), ...字们.slice(当前 + 1)].join(""),
    光标: 当前,
  };
}

/**
 * 按显示宽度折行，并记下每行覆盖的字形区间（起含、止不含）。
 * 显式换行符 \n 单独成行（行尾标记 换行=true），长行按显示宽度折。
 * @returns {{字们:string[], 行们:{段:string,起:number,止:number,换行:boolean}[]}}
 */
function 布局(文本, 宽) {
  const 字们 = 字形们(文本);
  const 行宽 = Math.max(1, Math.floor(Number(宽) || 1));
  const 行们 = [];
  let 段 = "";
  let 宽计 = 0;
  let 起 = 0;
  for (let i = 0; i < 字们.length; i += 1) {
    const 字 = 字们[i];
    if (字 === "\n") {
      行们.push({ 段, 起, 止: i, 换行: true });
      段 = "";
      宽计 = 0;
      起 = i + 1;
      continue;
    }
    const 字宽 = 显示宽度(字);
    if (宽计 + 字宽 > 行宽 && 段) {
      行们.push({ 段, 起, 止: i, 换行: false });
      段 = "";
      宽计 = 0;
      起 = i;
    }
    段 += 字;
    宽计 += 字宽;
  }
  行们.push({ 段, 起, 止: 字们.length, 换行: false });
  return { 字们, 行们 };
}

// 光标落在哪一行、行内显示第几列（列按显示宽度算，中文/emoji 算 2）
function 光标位置(行们, 光标) {
  const 位置 = Math.max(0, 光标);
  for (let 序 = 0; 序 < 行们.length; 序 += 1) {
    const 行 = 行们[序];
    if (位置 >= 行.起 && 位置 <= 行.止) {
      const 段字们 = 字形们(行.段);
      const 偏移 = 位置 - 行.起;
      let 列 = 0;
      for (let i = 0; i < Math.min(偏移, 段字们.length); i += 1) 列 += 显示宽度(段字们[i]);
      return { 行: 序, 列 };
    }
  }
  const 末 = 行们[行们.length - 1];
  return { 行: 行们.length - 1, 列: 显示宽度(末 ? 末.段 : "") };
}

// ↑↓：按显示列在上下行之间移动；目标行不够长就落到行尾
function 上下移动(文本, 光标, 按键, 宽) {
  const { 行们 } = 布局(文本, 宽);
  const 当前位置 = 光标位置(行们, 规整(光标, 字形们(文本)));
  const 目标序 = 当前位置.行 + (按键 === "down" ? 1 : -1);
  if (目标序 < 0 || 目标序 >= 行们.length) return 规整(光标, 字形们(文本));
  const 目标 = 行们[目标序];
  const 段字们 = 字形们(目标.段);
  let 列 = 0;
  let 偏移 = 0;
  while (偏移 < 段字们.length) {
    const 字宽 = 显示宽度(段字们[偏移]);
    if (列 + 字宽 > 当前位置.列) break;
    列 += 字宽;
    偏移 += 1;
  }
  return 目标.起 + 偏移;
}

/**
 * 给渲染层用：返回按显示宽度折好的行，光标所在行带 光标列（显示列）。
 * 光标若正好在满宽行的行尾，单独补一行空行放光标（否则光标格会撑破弹窗边框）。
 */
function 渲染行们(文本, 宽, 光标) {
  const { 行们, 字们 } = 布局(文本, 宽);
  const 位置 = 光标位置(行们, 规整(光标, 字们));
  const 显示 = 行们.map((行, 序) => ({ 段: 行.段, 光标列: 序 === 位置.行 ? 位置.列 : null }));
  if (显示[位置.行] && 显示[位置.行].光标列 >= 宽) {
    显示[位置.行].光标列 = null;
    显示.splice(位置.行 + 1, 0, { 段: "", 光标列: 0 });
  }
  const 光标行 = 显示.findIndex((行) => 行.光标列 !== null);
  return { 行们: 显示, 光标行 };
}

/**
 * 粘贴内容归一：终端里粘进来的换行有 \r\n、\r、\n 三种写法，
 * 统一成 \n 再插进缓冲——不然落盘的 JSON 里会混进 \r（在别的程序里看着像方块）。
 */
function 归一粘贴(文本) {
  return String(文本 ?? "").replace(/\r\n?/g, "\n");
}

module.exports = {
  字形们,
  移动光标,
  插入文本,
  删前,
  删后,
  布局,
  光标位置,
  上下移动,
  渲染行们,
  归一粘贴,
};
