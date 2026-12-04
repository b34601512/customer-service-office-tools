// issue #897/#899：3/4 号明细改成「待处理 + 全量镜像」两段式。
// 盯三件事：①镜像真的逐行列出来；②漏处理/超7天亮红、其余灰；③旧脚本缺镜像键时直说旧版，绝不补 0 条。
// 跑：node --test 客服工作巡检/tests/两段式.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const 项详情 = require("../tui/项详情");
const { 造明细页 } = require("../tui/明细TUI");
const { 状态色 } = require("../tui/颜色");

const 去色 = (文本) => String(文本).replace(/\x1b\[[0-9;]*m/g, "");
const 今天紧凑 = () => new Date().toLocaleDateString("sv-SE").replace(/-/g, "");

function 临时目录() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "两段式-"));
}

function 用目录(编号, 目录, 跑) {
  const 原 = 项详情.来源表[String(编号)].目录;
  项详情.来源表[String(编号)].目录 = 目录;
  try {
    return 跑();
  } finally {
    项详情.来源表[String(编号)].目录 = 原;
    fs.rmSync(目录, { recursive: true, force: true });
  }
}

test("#899 3 号今天真实数据：待处理 + 全量两段，全量逐行列、非电商/今天支付/已知例外写在标题里", () => {
  const 数 = 项详情.取详情(3);
  assert.ok(数.文件, "今天没有 ERP 未审核数据文件");
  assert.equal(数.段们.length, 2, "3 号必须两段");
  assert.match(数.段们[0].标题, /^待处理 \d+ 条$/);
  assert.match(数.段们[1].标题, /^全量 \d+ 条（非电商\d+\/今天支付\d+\/已知例外\d+）$/);
  assert.equal(数.段们[1].行们.length, 数.段们[1].标题.match(/^全量 (\d+) 条/)[1] * 1, "全量标题数字与行数不一致");
  assert.equal(数.列头.some((h) => h.文 === "漏处理"), true, "缺漏处理列");
  assert.equal(数.列头.some((h) => h.文 === "原因"), true, "缺原因列");
  assert.match(数.计数文, /^待处理 \d+ 条 · 全量 \d+ 条$/);
});

test("#899 3 号全量行颜色：漏处理 true 亮红、false 灰", () => {
  const 目录 = 临时目录();
  const 文件 = path.join(目录, `未审核-${今天紧凑()}-090000.json`);
  fs.writeFileSync(
    文件,
    JSON.stringify({
      检查时间: "2026/12/4 09:00:00",
      列表总数: 3,
      电商行数: 2,
      非电商行数: 1,
      待处理: [{ 单号: "A", 漏处理: true, 原因: "支付在昨天、还挂未审核" }],
      全部未审核: [
        { 单号: "A", 平台: "天猫", 店铺: "店A", 金额: "1", 漏处理: true, 原因: "支付在昨天、还挂未审核" },
        { 单号: "B", 平台: "京东", 店铺: "店B", 金额: "2", 漏处理: false },
        { 单号: "C", 平台: "阿里巴巴", 店铺: "店C", 金额: "3", 漏处理: false },
      ],
      今天支付: [{ 单号: "B" }],
      已知例外: [],
      统计: { 抓到: 3, 待处理: 1, 漏处理: 1 },
    }),
  );
  用目录(3, 目录, () => {
    const 数 = 项详情.取详情(3);
    assert.equal(数.段们[1].行们.length, 3);
    assert.deepEqual(数.段们[1].行色们, [状态色.失败, 状态色.未做, 状态色.未做]);
    // 漏处理列显示「是/空」，不把 true/false 丢给老板
    const 列 = 数.列头.findIndex((h) => h.文 === "漏处理");
    assert.equal(数.段们[1].行们[0][列], "是");
    assert.equal(数.段们[1].行们[1][列], "");
    // 原因列原样带出
    const 原因列 = 数.列头.findIndex((h) => h.文 === "原因");
    assert.equal(数.段们[1].行们[0][原因列], "支付在昨天、还挂未审核");
  });
});

test("#897 4 号今天真实数据：待处理 + 未付款两段，标题带超7天条数", () => {
  const 数 = 项详情.取详情(4);
  assert.ok(数.文件, "今天没有补差表数据文件");
  assert.equal(数.段们.length, 2, "4 号必须两段");
  assert.match(数.段们[0].标题, /^待处理 \d+ 条$/);
  assert.match(数.段们[1].标题, /^未付款 \d+ 条（超7天 \d+ 条）$/);
  assert.match(数.计数文, /^待处理 \d+ 条 · 未付款 \d+ 条（超7天 \d+）$/);
  assert.equal(数.列头.some((h) => h.文 === "超7天"), true, "缺超7天列");
});

test("#897 4 号未付款：超7天排前面且亮红，其余正文色", () => {
  const 目录 = 临时目录();
  const 文件 = path.join(目录, `补差表-${今天紧凑()}-090000.json`);
  fs.writeFileSync(
    文件,
    JSON.stringify({
      检查时间: "2026/12/4 09:00:00",
      表: "汇总",
      阈值天数: 7,
      扫描行数: 4,
      待处理数: 1,
      未付款数: 3,
      待处理: [{ 行号: 9, 订单号: "O9", 已过天数: 9, 超7天: true }],
      未付款: [
        { 行号: 2, 订单号: "O2", 已过天数: 2, 超7天: false },
        { 行号: 9, 订单号: "O9", 已过天数: 9, 超7天: true },
        { 行号: 5, 订单号: "O5", 已过天数: 5, 超7天: false },
      ],
      统计: { 扫到: 4, 待处理: 1, 未付款: 3, 未付款超7天: 1 },
    }),
  );
  用目录(4, 目录, () => {
    const 数 = 项详情.取详情(4);
    const 段 = 数.段们[1];
    assert.equal(段.行们.length, 3);
    // 超7天那行必须排最前
    assert.equal(段.行们[0][0], "9");
    assert.deepEqual(段.行色们, [状态色.失败, 状态色.正文, 状态色.正文]);
    assert.match(段.标题, /超7天 1 条/);
  });
});

test("#899 旧版 ERP 文件没有全量镜像：直说旧版，页面不出现「全量 0 条」", () => {
  const 目录 = 临时目录();
  fs.writeFileSync(
    path.join(目录, `未审核-${今天紧凑()}-090000.json`),
    JSON.stringify({ 检查时间: "2026/12/4 09:00:00", 列表总数: 0, 待处理: [], 已知例外: [], 今天支付: [] }),
  );
  用目录(3, 目录, () => {
    const 数 = 项详情.取详情(3);
    assert.ok(数.提示们.some((x) => /这份结果是旧版脚本，没有全量镜像/.test(x)), JSON.stringify(数.提示们));
    assert.doesNotMatch(数.计数文, /全量 0 条/);
    const 页 = 造明细页({ 标题: 数.标题, 取数据: () => 数 });
    const 全 = 去色(页.render({ columns: 150, contentHeight: 40, 选中: 0 }).join("\n"));
    assert.match(全, /这份结果是旧版脚本，没有全量镜像/);
    assert.doesNotMatch(全, /全量 0 条/);
  });
});

test("#897 旧版补差文件没有未付款：直说旧版，页面不出现「未付款 0 条」", () => {
  const 目录 = 临时目录();
  fs.writeFileSync(
    path.join(目录, `补差表-${今天紧凑()}-090000.json`),
    JSON.stringify({ 检查时间: "2026/12/4 09:00:00", 表: "汇总", 阈值天数: 7, 扫描行数: 10, 待处理数: 0, 待处理: [] }),
  );
  用目录(4, 目录, () => {
    const 数 = 项详情.取详情(4);
    assert.ok(数.提示们.some((x) => /金山脚本还是旧版，拿不到未付款/.test(x)), JSON.stringify(数.提示们));
    assert.doesNotMatch(数.计数文, /未付款 0 条/);
    const 页 = 造明细页({ 标题: 数.标题, 取数据: () => 数 });
    const 全 = 去色(页.render({ columns: 150, contentHeight: 40, 选中: 0 }).join("\n"));
    assert.match(全, /金山脚本还是旧版，拿不到未付款/);
    assert.doesNotMatch(全, /未付款 0 条/);
  });
});

test("#897 两段式页面：段标题、镜像行、原因都真的渲染出来（不是只放在数据里）", () => {
  const 目录 = 临时目录();
  fs.writeFileSync(
    path.join(目录, `未审核-${今天紧凑()}-090000.json`),
    JSON.stringify({
      检查时间: "2026/12/4 09:00:00",
      列表总数: 1,
      电商行数: 1,
      非电商行数: 0,
      待处理: [{ 单号: "SO-TEST-1", 平台: "天猫", 店铺: "店A", 金额: "9", 漏处理: true, 原因: "昨天的单还挂着" }],
      全部未审核: [
        { 单号: "SO-TEST-1", 平台: "天猫", 店铺: "店A", 金额: "9", 漏处理: true, 原因: "昨天的单还挂着" },
      ],
      今天支付: [],
      已知例外: [],
      统计: { 抓到: 1, 待处理: 1, 漏处理: 1 },
    }),
  );
  用目录(3, 目录, () => {
    const 数 = 项详情.取详情(3);
    const 页 = 造明细页({ 标题: 数.标题, 取数据: () => 数 });
    const 全 = 去色(页.render({ columns: 160, contentHeight: 45, 选中: 0 }).join("\n"));
    assert.match(全, /待处理 1 条/);
    assert.match(全, /全量 1 条（非电商0\/今天支付0\/已知例外0）/);
    assert.match(全, /SO-TEST-1/);
    assert.match(全, /昨天的单还挂着/);
  });
});
