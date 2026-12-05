// #914（黎路遥 2026-12-05 09:56 TUI 备注「wu fa xie zhong wen?」）：
// 内联备注框是 raw mode，中文输入法候选框不出现；设计好的后路是 Ctrl+N 开独立小窗。
// 但 tuiApp 只翻了 Ctrl+C，\x0e 原样传给页面，写弹窗永远收不到 "ctrl-n" → 老板按了没反应。
// 这条锁死：Ctrl+N → "ctrl-n"；Ctrl+C 不受影响。
const test = require("node:test");
const assert = require("node:assert");
const { 翻译按键字符, 解析转义键 } = require("D:/硅基公司/共享/工具/tui/tuiApp");

test("Ctrl+N 翻成 ctrl-n（备注弹窗开中文小窗）", () => {
  assert.equal(翻译按键字符("\x0e"), "ctrl-n");
});

test("Ctrl+C 仍翻成 ctrl-c（退出没被带坏）", () => {
  assert.equal(翻译按键字符("\x03"), "ctrl-c");
});

// 22号 的备注编辑器直接认 "\x0e"（`键 === "\x0e" || 键 === "ctrl-n"`），
// 总看板的写弹窗只认 "ctrl-n"——这就是「22号 能打中文、总看板只能拼音」的根因。
// 框架翻译后，写弹窗必须真的把 ctrl-n 交给「开小窗」回调，不能只翻译不接。
test("ctrl-n 进写弹窗：关弹窗并调小窗回调", () => {
  const 写弹窗 = require("../tui/写弹窗");
  let 开了 = 0;
  const 弹 = 写弹窗.开({
    名: "测试项",
    原文本: "",
    存: () => "不该走存盘",
    小窗: () => {
      开了 += 1;
      return "已开独立小窗";
    },
  });
  const 果 = 写弹窗.处理键("ctrl-n", 弹, { 内宽: 30 });
  assert.equal(开了, 1);
  assert.equal(果.关了, true);
  assert.equal(果.提示, "已开独立小窗");
});

// 老板 2026-12-05：「所有快捷都改成不要切换中英文就可以按」。
// 字母键会被中文输入法先吃掉；F1~F12 不经过 IME。这里锁死两种终端序列。
test("F2/F5/F8/F9 转义序列（SS3 与 CSI）都认", () => {
  assert.equal(解析转义键("\x1bOQ"), "f2");
  assert.equal(解析转义键("\x1b[12~"), "f2");
  assert.equal(解析转义键("\x1b[15~"), "f5");
  assert.equal(解析转义键("\x1b[19~"), "f8");
  assert.equal(解析转义键("\x1b[20~"), "f9");
  assert.equal(解析转义键("\x1b[24~"), "f12");
  // 方向键没有被功能键映射带坏
  assert.equal(解析转义键("\x1b[A"), "up");
  assert.equal(解析转义键("\x1b[B"), "down");
});

// 老板 2026-12-05：「备注的中文输入时好时坏」根因回归锁死：
// 1. 焦点切换 \x1b[I / \x1b[O、私有 CSI \x1b[?2004h、未知 SS3 \x1bOM 必须立刻收口为 unknown，
//    绝不能滞留在 escapeBuffer 里吃掉后续 10 个中文字符；
// 2. 即使 escapeBuffer 里残留半截序列，遇到非 ASCII 中文也必须立刻清空并放行中文；
// 3. 跨 chunk 拆开的 UTF-8 中文字节必须由 StringDecoder 拼回，不能变乱码。
test("未知 CSI/SS3 序列不吞后续中文，且跨块 UTF-8 正常解码", () => {
  const { TUI应用 } = require("D:/硅基公司/共享/工具/tui/tuiApp");
  assert.equal(解析转义键("\x1b[I"), "unknown");
  assert.equal(解析转义键("\x1b[O"), "unknown");
  assert.equal(解析转义键("\x1b[?2004h"), "unknown");
  assert.equal(解析转义键("\x1bOM"), "unknown");

  const 收到 = [];
  const app = new TUI应用({
    pages: [{ key: "1", title: "测", handleKey: (k) => { 收到.push(k); return true; }, render: () => [] }],
    output: { columns: 80, rows: 24, write() {}, on() {}, removeListener() {} },
  });
  // 焦点切换序列后紧跟中文
  app.消费输入(Buffer.from("\x1b[I你好世界\x1b[O确认", "utf8"));
  // 半截未完转义序列后直接来中文
  app.消费输入(Buffer.from("\x1b[", "utf8"));
  app.消费输入(Buffer.from("测", "utf8"));
  // 拆成两半的 UTF-8 字节（"试" = E8 AF 95）
  const 字 = Buffer.from("试", "utf8");
  app.消费输入(字.subarray(0, 2));
  app.消费输入(字.subarray(2));

  assert.equal(收到.join(""), "你好世界确认测试");
});
