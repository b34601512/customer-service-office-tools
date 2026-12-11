// 总看板数据层单测：清单归拢、勾/未勾、统计口径自洽、按负责人分块
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { 读清单, 读状态, 读总览, 今天 } = require("../tui/读巡检单");

test("清单：能读到棒/项，每项都有编号和名字", () => {
  const 清单 = 读清单();
  assert.ok(Array.isArray(清单.棒) && 清单.棒.length >= 3, "至少三棒");
  const 全部项 = 清单.棒.flatMap((b) => b.项 || []);
  assert.ok(全部项.length >= 13, `主项应 13 个以上，实得 ${全部项.length}`);
  assert.ok(全部项.every((x) => Number.isInteger(x.编号) && x.名 && x.验收));
});

test("状态：读今天文件，项是 编号→{完,时,备注}", () => {
  const 状态 = 读状态();
  assert.equal(状态.日期, 今天());
  for (const [号, 态] of Object.entries(状态.项)) {
    assert.match(号, /^\d+$/);
    assert.equal(typeof 态.完, "boolean");
  }
});

test("总览：完成数 ≤ 总数，且每块完成数 = 该块 ✔ 行数", () => {
  const 总览 = 读总览();
  const 统 = 总览.统计;
  assert.ok(统.完成 <= 统.总, "完成不该超过总数");
  assert.equal(统.总, 总览.明细.length);
  assert.equal(统.完成 + 统.未跑, 统.总);
  for (const 块 of 总览.模块) {
    assert.equal(块.完成, 块.项行.filter((x) => x.完).length, `${块.负责人} 完成数对不上`);
    assert.equal(块.总数, 块.项行.length);
  }
});

test("总览：模块顺序与负责人固定（巡检员→发票→后台专员→天猫申诉专员）", () => {
  const 总览 = 读总览();
  const 负责人们 = 总览.模块.map((b) => b.负责人);
  assert.deepEqual(负责人们, ["霍青桐", "李沅芷", "骆冰", "仪琳"]);
});

test("总览：没打勾、没机核、没手工标的项一律 完=false，不会因为备注有字就算完成", () => {
  const 总览 = 读总览();
  for (const 项 of 总览.明细) {
    // 完 的合法来源有三：人勾(时)、机器核到(程序完)、老板手工标(F8, 手工)——三者皆无才不许算完成
    if (!项.时 && !项.手工 && !项.程序完) assert.equal(项.完, false, `${项.名} 没有任何完成来源却算完成`);
  }
});
