// issue #903（老板 2026-12-04「背景色不一致啊」）：
// 选中行只许有一个底色，三态靠符号自己的前景色区分——绿 ●、灰 ○、红 ✕。
// 上一版按状态给格子铺 bgGreen/bgGray/bgRed，一行被切成三块花底；这组测试锁住“底一致、符号不同色”。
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
const 底色码 = /\x1b\[(?:4\d|10\d|48;5;\d+)m/g;

test("#903 选中行统一底色：绿点/灰点/红叉只留符号色，整行底色一致", () => {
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
    // 整行只有一种底色，且每一段都铺到了（含分隔空格/竖线/补白）
    const 背们 = [...文.matchAll(底色码)].map((m) => m[0]);
    assert.ok(背们.length > 0, `${名}点没有底色`);
    assert.equal(new Set(背们).size, 1, `${名}点这一行出现多种底色：${[...new Set(背们)].join("、")}`);
    assert.equal(背们[0], "\x1b[48;5;17m", `${名}点底色不是唯一的选中底`);
    // 不再用反色：反色会把符号色翻成背景块，正是上一版“花底”的来源
    assert.doesNotMatch(文, /\x1b\[7m/, `${名}点还在用反色`);
  }

  // 底色一致，但三态符号自己的前景色必须不同：●亮绿 / ○灰 / ✕亮红
  assert.match(绿, /\x1b\[48;5;17m\x1b\[92m●/, "绿点没保住绿色");
  assert.match(灰, /\x1b\[48;5;17m\x1b\[90m○/, "灰点没保住灰色");
  assert.match(红, /\x1b\[48;5;17m\x1b\[91m✕/, "红叉没保住红色");
  // 上一版的分状态底不许再出现
  for (const 旧底 of ["\x1b[42m", "\x1b[100m", "\x1b[41m"]) {
    assert.doesNotMatch(绿, new RegExp(旧底.replace("[", "\\[")), `又出现分状态底 ${旧底}`);
    assert.doesNotMatch(灰, new RegExp(旧底.replace("[", "\\[")), `又出现分状态底 ${旧底}`);
    assert.doesNotMatch(红, new RegExp(旧底.replace("[", "\\[")), `又出现分状态底 ${旧底}`);
  }
});

test("#903 离屏渲染真帧：选中行是一整条同色底，绿点仍是绿的", () => {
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
  const 选中行 = 全帧.split(/\r?\n/).find((x) => x.includes("\x1b[48;5;17m") && x.includes("●"));
  assert.ok(选中行, "帧里找不到带统一底色的选中行");
  assert.match(选中行, /\x1b\[48;5;17m/, "选中行没有统一底色");
  assert.doesNotMatch(选中行, /\x1b\[7m/, "选中行还在用反色");
  assert.match(选中行, /●/, "选中行里没有完成符号 ●");
  // 绿点必须是「统一底 + 亮绿前景」，不是绿底块（单元格可能居中，符号前有空格）
  assert.match(选中行, /\x1b\[48;5;17m\x1b\[92m *●/, "绿点没有保留自己的绿色");
  // 整行只出现一种底色
  const 背们 = [...选中行.matchAll(底色码)].map((m) => m[0]);
  assert.equal(new Set(背们).size, 1, `选中行出现多种底色：${[...new Set(背们)].join("、")}`);
});

test("#903 三态语义没被改：完成绿●、未做灰○、失败红✕；选中底只此一个", () => {
  assert.equal(状态符.完成, "●");
  assert.equal(状态符.未做, "○");
  assert.equal(状态符.失败, "✕");
  assert.equal(状态色.完成, "brightGreen");
  assert.equal(状态色.未做, "gray");
  assert.equal(状态色.失败, "brightRed");
  // 选中底收敛成一个值，不再按状态分三块
  assert.equal(typeof 选中底, "string");
  assert.equal(选中底, "bgDark");
});
