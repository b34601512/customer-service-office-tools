// issue #903 追加（老板 2026-12-04 11:42「选中后是否也可以是绿点呢」）：
// 总览选中行不能把三态符号染成黑点——完成仍是绿 ●、未做灰 ○、失败红 ✕。
// 跑：node --test 客服工作巡检/tests/选中绿点.test.js
const test = require("node:test");
const assert = require("node:assert");
const { EventEmitter } = require("node:events");
const path = require("node:path");

const 共享 = "D:/硅基公司/共享/工具/tui";
const { TUI应用 } = require(path.join(共享, "tuiApp.js"));
const 总看板 = require("../tui/总巡检TUI");
const { 状态色, 状态符, 选中底 } = require("../tui/颜色");

const 假单元 = (文, 色) => ({ 文, 色 });

test("#903 选中行反色 + 语义色作底：绿点、灰点、红叉都保留自己的颜色", () => {
  const 造 = (符号, 色) =>
    总看板.选中行渲染(
      [6, 6, 20, 6],
      [假单元("1", "brightWhite"), 假单元(符号, 色), 假单元("任务"), 假单元("0", 状态色.完成)],
      80,
    );

  const 绿 = 造(状态符.完成, 状态色.完成);
  const 灰 = 造(状态符.未做, 状态色.未做);
  const 红 = 造(状态符.失败, 状态色.失败);

  for (const [名, 文] of [
    ["绿", 绿],
    ["灰", 灰],
    ["红", 红],
  ]) {
    assert.match(文, /\x1b\[7m/, `${名}点丢了反色`);
  }
  // 反色(7m) + 语义色作底(42/100/41) + 字设亮白(97)
  assert.match(绿, /\x1b\[7m\x1b\[42m\x1b\[97m/, "绿点没保住绿色（应为反色+绿底）");
  assert.match(灰, /\x1b\[7m\x1b\[100m\x1b\[97m/, "灰点没保住灰色");
  assert.match(红, /\x1b\[7m\x1b\[41m\x1b\[97m/, "红叉没保住红色");
  // 只映射三态：待办黄不在选中底表里，别把黄数字也弄成亮白底上的黄字
  assert.equal(选中底[状态色.待办], undefined);
  assert.doesNotMatch(绿, /\x1b\[43m/);
});

test("#903 离屏渲染真帧：选中行同时有反色和绿点（不是只调函数）", () => {
  const out = new EventEmitter();
  out.columns = 140;
  out.rows = 45;
  out.帧 = [];
  out.write = (s) => out.帧.push(s);
  const app = new TUI应用({
    title: "客服工作巡检·总看板",
    pages: [总看板.造清单页()],
    output: out,
    statusBarProvider: () => ["x"],
  });
  app.running = true;
  app.lastFrameLines = null;
  app.总览 = require("../tui/读巡检单").读总览();
  app.提示 = "";
  app.相位 = 0;
  const 序 = app.总览.明细.findIndex((x) => x.完 || x.手工);
  assert.ok(序 >= 0, "样例清单里没有已完成的项，无法验证绿点");
  app.选中 = 序;
  app.render();

  const 全帧 = out.帧.join("");
  const 选中行 = 全帧.split(/\r?\n/).find((x) => x.includes("\x1b[42m") && x.includes("●"));
  assert.ok(选中行, "帧里找不到带绿底/绿点的选中行（可能只反色没保住绿）");
  assert.match(选中行, /\x1b\[7m/, "选中行里没有反色");
  assert.match(选中行, /\x1b\[42m/, "选中行里没有绿底（绿点会被反色染黑）");
  assert.match(选中行, /●/, "选中行里没有完成符号 ●");
  // 保证不是「绿底但没反色」：反色码必须在绿底之前/同一段里
  assert.match(选中行, /\x1b\[7m[^\n]*\x1b\[42m/, "反色码和绿底没有同时出现在选中行");
});

test("#903 三态语义没被改：完成绿●、未做灰○、失败红✕", () => {
  assert.equal(状态符.完成, "●");
  assert.equal(状态符.未做, "○");
  assert.equal(状态符.失败, "✕");
  assert.equal(选中底[状态色.完成], "bgGreen");
  assert.equal(选中底[状态色.未做], "bgGray");
  assert.equal(选中底[状态色.失败], "bgRed");
});
