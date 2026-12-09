// 自动刷新间隔设置弹窗（总看板与子项目明细页共用）
"use strict";
const { 造弹窗 } = require("./弹窗");
const 新鲜度引擎 = require("./新鲜度引擎");

function 开({ 编号, 项名, 存后, 配置路径 }) {
  const cfg = 新鲜度引擎.取项配置(编号, 配置路径);
  // 当前值已在上面单独显示；输入框留空，避免新值接在旧值后面（1800 + 1m 会变 18001m）。
  const 初始 = "";
  return {
    编号: Number(编号),
    项名: String(项名 || `#${编号}`),
    原秒: cfg.自动刷新秒,
    输入: 初始,
    错误: "",
    存后,
    配置路径,
  };
}

function 画(弹, 终端宽) {
  const 窗 = 造弹窗(终端宽);
  窗.线("顶");
  窗.框(`设置自动刷新 · ${弹.项名}`, "brightCyan");
  窗.线("中");
  const 现 = 新鲜度引擎.格式化间隔(弹.原秒);
  窗.塞(`当前自动刷新：${现}`, "white");
  窗.塞("输入刷新周期：如 30（秒）、5m（分）、1h（时）、0（关闭）", "brightYellow");
  窗.塞("", "white");
  窗.塞(`> ${弹.输入}_`, "brightWhite");
  if (弹.错误) {
    窗.塞(弹.错误, "brightRed");
  }
  窗.塞("", "white");
  窗.线("单");
  窗.框("Enter 保存　Backspace 删除　Esc 取消", "brightYellow");
  窗.完成();
  return 窗.行们;
}

function 处理键(键, 弹) {
  if (键 === "escape") {
    return { 关了: true, 提示: "已取消设置自动刷新" };
  }
  if (键 === "enter" || 键 === "return") {
    const 秒 = 新鲜度引擎.解析时长输入(弹.输入);
    if (秒 === null) {
      弹.错误 = "格式不对：请输入 0 或 数字+单位（如 30s / 5m / 1h）";
      return { 关了: false };
    }
    新鲜度引擎.设自动刷新(弹.编号, 秒, 弹.配置路径);
    const 话 = 秒 > 0 ? `已设置「${弹.项名}」自动刷新：每 ${新鲜度引擎.格式化间隔(秒)}` : `已关闭「${弹.项名}」自动刷新`;
    if (typeof 弹.存后 === "function") 弹.存后(秒, 话);
    return { 关了: true, 提示: 话 };
  }
  if (键 === "backspace") {
    弹.输入 = 弹.输入.slice(0, -1);
    弹.错误 = "";
    return { 关了: false };
  }
  if (typeof 键 === "string" && 键.length === 1 && /^[0-9a-zA-Z\u4e00-\u9fa5.]$/.test(键)) {
    if (弹.输入.length < 16) 弹.输入 += 键;
    弹.错误 = "";
    return { 关了: false };
  }
  return { 关了: false };
}

module.exports = { 开, 画, 处理键 };
