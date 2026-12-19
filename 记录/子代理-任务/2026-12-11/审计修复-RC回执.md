# 审计修复 RC 回执 · 9号 PNG 标红截断＋对比页 T-2 标记（V2-3/V2-4）2026-12-11

来源：`全仓审计-轮1-视角2回执.md` V2-3、V2-4（已读全文）。项目：`D:/硅基公司/员工/03.巡检员·霍青桐/专项/9.客服数据自动更新`。

## 一、两处改动（文件＋行）

改动范围恰为任务书允许的两处行为面＋其单测，共 3 个文件（`git diff --numstat -- .` 项目内）：

```
3	1	员工/03.巡检员·霍青桐/专项/9.客服数据自动更新/scripts/报表引擎/画图.cjs
1	1	员工/03.巡检员·霍青桐/专项/9.客服数据自动更新/src/cli/tui/pages/reports.js
132	0	员工/03.巡检员·霍青桐/专项/9.客服数据自动更新/tests/响应时间标红.test.js
```

### V2-3 PNG 柱状卡截断标红

- `scripts/报表引擎/画图.cjs:78-80`（`柱状卡()`）：去掉无条件 `.slice(0, 8)`，改为全量排序出图，并加注释说明为何不再截断：

```js
  // V2-3：不再 slice(0,8) 截断——截断会把真末名切掉、红柱落到截断后的末根（错人）。
  // 全员出图与 TUI 画排名卡同口径（排序卡片全量）；人数增多时柱变窄，但正确性优先于图面整齐。
  const list = 排序卡片(card.rows, card.key, card.dir);
```

- 标红调用在同文件 `:96` `是否标红末一(card, i, list.length, v)`——`list` 不再截断，`list.length` 即真实总人数、`i` 即真实总序末位。`scripts/报表引擎/口径.cjs` 的 `是否标红末一` 契约**零改动**（该文件不在 diff 内，`git diff --numstat` 对其为空）。

#### 截断策略选择理由（选「去截断」，不选「保留末名截断」）

任务书二选一：① 去掉 `slice(0,8)`；② 截断时按排序方向保留真末名并让标红认真实总序。选 ①，理由：

1. **图面可接受（定量）**：`画图.cjs` 卡宽固定（`SVG_W=346`, `CARD_H` 不变），柱宽本就按人数自适应（`slot = SVG_W / list.length`，`bw = clamp(slot*0.52, 14, 38)`）。9 人时 `slot≈38.4px`、`bw≈20px`，12px 字号的 3 字人名约 36px，刚好放进槽宽；今日实际人数售前 5 / 售后 5（≤8）时 `slice` 本是空操作，**今日图面一字不变**。
2. **选 ② 反而留暗坑**：截断＋保末名等于「中段的人从图上消失、只留首尾」，读者无从知道有人被藏，且 PNG 与 TUI（`reports.js` 画排名卡用 `排序卡片` 全量、不截断）继续是两套人数下限；以后任何只改截断不改标红的再改动都会重演 V2-3。选 ① 后 PNG 与 TUI 共用同一全量排序真源，人数下限一致。
3. **图面影响（如实记）**：>8 人/组时柱变窄、柱下人名变密；若将来一组涨到 20 人以上，`bw` 触底 14px、人名可能挤叠——那时该做的是标签抽稀/旋转类排版改版，不是恢复截断（截断是「结论错」，拥挤只是「难读」，且须届时单独立项）。本轮按任务书「选去截断若图面可接受」执行，不预支未发生的人数做过度设计。

#### 修前/修后离线复现（同一 9 人构造，非今日数据）

构造：9 名售后，接待量 101..109、3分钟率 98%..90%、响应 14..30 秒；调 `对比卡片()+生成对比HTML()` 纯函数抠卡（不截图、不开浏览器）。

修前（`slice(0,8)` 时）：

```
售后接待量 n= 8 redName= 售后2    ← 真末名 售后1=101 被切掉，红错人（与审计 V2-3 原文一致）
售后3分钟响应率（不含京东6店） n= 8 redName= 售后8    ← 真末名 售后9 被切掉
售后平均响应时间 n= 8 redName= 售后8    ← 真末名 售后9=30 被切掉
```

修后（同构造重跑）：

```
售后接待量 n= 9 redIdx= 8 redName= 售后1
售后3分钟响应率（不含京东6店） n= 9 redIdx= 8 redName= 售后9
售后平均响应时间 n= 9 redIdx= 8 redName= 售后9
```

三卡均 9 人全员出图、红柱唯一且落在真末名。

### V2-4 客服对比页「不是 T-2」标记

- `src/cli/tui/pages/reports.js:840`（`createComparePage().render()` 页头）：补 `${d.期不是T2 ? "　不是 T-2" : ""}`，与同文件店铺对比页头 `:739` 同式，复用已有 `期不是T2` 标志、**不新造字段**：

```js
      行.push(ansi.colorize(`客服对比数据　${d.期.开始日} ~ ${d.期.结束日}${d.期不是T2 ? "　不是 T-2" : ""}`, "brightWhite"));
```

- 趋势页不吃期，未动；报表期口径（`选T2区间`/回退逻辑）未动。

## 二、新增单测（落点：既有套件 `tests/响应时间标红.test.js`）

落点理由：该文件已是「PNG 红柱 HTML＋TUI 客服对比整页渲染」双路断言的现有套件（`排序卡片/是否标红末一` 真源、合成 `数据源.读明细` 替身、整页抠卡惯例都在这份文件里），两条新测试沿用同一惯例，不另起新文件。文件由 10 条增至 12 条。

### V2-3 9 人构造单测原文（`tests/响应时间标红.test.js:687-730`）

```js
// ── V2-3 审计修复（2026-12-11）：PNG 柱状卡不再 slice(0,8) 截断，9 人红柱须是真末名 ──
test("V2-3 PNG柱状卡9人：不截断、红柱是真末名（desc接待量/3分钟率与asc响应同验）、与TUI全员排序一致", () => {
  // 接待量 101..109：真末名（desc 末尾）是售后1=101；3分钟率 98%..90%：真末名是售后9；响应 14..30 秒升序：真末名是售后9=30。
  // 旧 slice(0,8) 时这三张卡各切掉真末名、红柱错落在截断后末根（售后2/售后8/售后8）。
  const people = Array.from({ length: 9 }, (_, idx) => {
    const i = idx + 1;
    return 人({ name: `售后${i}`, post: "售后", sess: 100 + i, fastRate: 0.99 - i * 0.01, art: 12 + i * 2 });
  });
  const { cards, postHasSales } = 对比卡片(people, 没目标);
  const { html } = 生成对比HTML({
    startISO: "2026-12-01", endISO: "2026-12-08", people, cards, postHasSales,
    postStoresWithSales: [], 目标: 没目标,
  });
  const 抠卡 = (标题) => {
    const 段 = html.split('<div class="card"><h3>').find((s) => s.startsWith(标题 + "</h3>"));
    assert.ok(段, `HTML 里要有卡「${标题}」`);
    return {
      fills: [...段.matchAll(/<rect[^>]*fill="(#[0-9a-f]+)"\/>/g)].map((m) => m[1]),
      names: [...段.matchAll(/class="name">([^<]+)<\/text>/g)].map((m) => m[1]),
      vals: [...段.matchAll(/class="val">([^<]+)<\/text>/g)].map((m) => m[1]),
    };
  };
  const 断言卡 = (标题, key, dir, 期望末名, 期望末值) => {
    const 卡 = cards.find((c) => c.title === 标题);
    assert.ok(卡, `对比卡片要有「${标题}」`);
    assert.equal(卡.dir, dir, 标题);
    // TUI 画排名卡（reports.js）用的就是排序卡片() 全量排序、不截断——PNG 图上顺序须与它逐名一致。
    const 期望序 = 排序卡片(卡.rows, key, 卡.dir);
    const { fills, names, vals } = 抠卡(标题);
    assert.equal(names.length, 9, `${标题}：9 人必须全员出图，不得被截断`);
    assert.deepEqual(names, 期望序.map((p) => p.name), `${标题}：图上顺序须与 TUI 全员排序（排序卡片全量）一致`);
    assert.equal(names[names.length - 1], 期望末名, `${标题}：真末名不得被截掉`);
    assert.equal(vals[vals.length - 1], 期望末值, `${标题}：末根数值须是真末名的值`);
    assert.equal(fills.filter((f) => f === "#e5484d").length, 1, `${标题}：红柱只能有 1 根`);
    assert.equal(fills[fills.length - 1], "#e5484d", `${标题}：红柱必须落在真末名上`);
    assert.ok(fills.slice(0, -1).every((f) => f === "#2b6cf5"), `${标题}：非末名不得标红`);
    // 口径真源对照：以真实总人数/真实末位调用，末一红、倒数第二不红。
    assert.equal(是否标红末一(卡, 期望序.length - 1, 期望序.length, 期望序[期望序.length - 1][key]), true, `${标题}：真末位判红`);
    assert.equal(是否标红末一(卡, 期望序.length - 2, 期望序.length, 期望序[期望序.length - 2][key]), false, `${标题}：倒数第二不红`);
  };
  断言卡("售后接待量", "sess", "desc", "售后1", "101");
  断言卡("售后3分钟响应率（不含京东6店）", "fastRate", "desc", "售后9", "90.00%");
  断言卡("售后平均响应时间", "art", "asc", "售后9", "30.00");
});
```

与 TUI 口径一致对照方式：TUI 画排名卡（`reports.js:500`）取序用的就是 `排序卡片()` 全量（本测试以同一函数全量序为期望序，逐名比对图上顺序，并以真实总序调 `是否标红末一` 验末一红/倒二不红）——即 PNG 与 TUI 共用同一排序＋同一标红真源。

### V2-4 单测（`tests/响应时间标红.test.js:732-`）

离线构造双对照（沿用本文件既有 TUI 整页替身惯例：合成行替换 `数据源.读明细`、`读快照目录` 返空、小蟹缓存替身、5号根指空临时目录，`finally` 全还原）：

- 回退期：行结束日＝T-2−1 天 → `选T2区间` 必抛错 → `取数据()` 回退最新期且 `期不是T2=true`；断言页头含 ``客服对比数据　${开始日} ~ ${结束日}　不是 T-2``。
- 正常期对照：同一替身换结束日＝`数据源.T2日期()` 的行（`onEnter()` 清缓存后重渲）；断言页头期间正确且**不含**「不是 T-2」。

## 三、验证：npm test 修后汇总原文

先单跑相关文件（均绿）：`tests/响应时间标红.test.js` 12/12、`tests/reportEngine.test.js` 23/23、`tests/加框宽度.test.js` 5/5。再全量 `npm test`（链尾 `test:hybrid` 为 `hybridBrowser.test.js`，非 integration 浏览器测，未跑 `test:browser`），退出码 **EXIT:0**，日志中 `fail` 非零计数 0。node:test 各文件汇总原文（按日志出现顺序，其余 assert 式文件输出 PASS/全部通过行、链以 `&&` 串联走到末尾）：

```
ℹ tests 23
ℹ suites 0
ℹ pass 23
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 74.6967
ℹ tests 4
ℹ suites 0
ℹ pass 4
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 1619.9149
ℹ tests 5
ℹ suites 0
ℹ pass 5
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 13.2525
ℹ tests 5
ℹ suites 0
ℹ pass 5
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 19.1661
ℹ tests 7
ℹ suites 0
ℹ pass 7
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 35.1251
ℹ tests 5
ℹ suites 0
ℹ pass 5
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 648.2334
ℹ tests 12
ℹ suites 0
ℹ pass 12
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 590.2848
ℹ tests 25
ℹ suites 0
ℹ pass 25
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 461.8717
```

（12 条那份即 `响应时间标红.test.js`，含本轮新增 V2-3、V2-4 两条，均 ✔；25 条为链尾 hybridBrowser。）

## 四、声明与卡点

- **未重启窗**：未启动/重启任何 9号 TUI 窗、未执行任何启动器（含干跑），老板正开着的九号 TUI 窗全程未动；收口重启验收按任务书留给婉清。
- **未改口径契约**：`scripts/报表引擎/口径.cjs`（含 `是否标红末一`）零改动；PNG 输出文件名、报表期口径（`选T2区间`/回退逻辑、趋势页）均未动。
- **未用真窗验证**：仅既有纯函数测试（`生成对比HTML` 抠卡断言＋TUI 整页合成替身渲染），未调 `截图()`、未开浏览器真窗、未生成/覆盖任何 PNG 产物。
- **未提交**：改动仅在工作区 3 个文件，未 `git commit`。
- **卡点**：代码侧无卡点。验收卡点：球在木婉清手里——需重启九号 TUI 窗目视客服对比页头（正常期无标记）＋下期跑批 PNG 目视；9 人以上场景今日无真实数据，已由 V2-3 构造单测覆盖。**无需老板现在操作**（不需老板动手，婉清重启验收即可）。
