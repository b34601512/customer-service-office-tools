// #914（黎路遥 2026-12-05 09:56 TUI 备注「wu fa xie zhong wen?」）：
// 内联备注框是 raw mode，中文输入法候选框不出现；设计好的后路是 Ctrl+N 开独立小窗。
// 但 tuiApp 只翻了 Ctrl+C，\x0e 原样传给页面，写弹窗永远收不到 "ctrl-n" → 老板按了没反应。
// 这条锁死：Ctrl+N → "ctrl-n"；Ctrl+C 不受影响。
const test = require("node:test");
const assert = require("node:assert");
const { 翻译按键字符 } = require("D:/硅基公司/共享/工具/tui/tuiApp");

test("Ctrl+N 翻成 ctrl-n（备注弹窗开中文小窗）", () => {
  assert.equal(翻译按键字符("\x0e"), "ctrl-n");
});

test("Ctrl+C 仍翻成 ctrl-c（退出没被带坏）", () => {
  assert.equal(翻译按键字符("\x03"), "ctrl-c");
});
