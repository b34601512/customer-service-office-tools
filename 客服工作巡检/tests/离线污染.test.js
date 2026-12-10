// #898 根因兜底：看板挑「今天最新 json」时必须跳过离线/测试数据。
// 离线文件如果比在线结果新，旧逻辑会挑它，0 行看起来跟「真没有」一模一样。
// 跑：node --test 客服工作巡检/tests/离线污染.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const 项详情 = require("../tui/项详情");
const { 造明细页 } = require("../tui/明细TUI");

const 去色 = (文本) => String(文本).replace(/\x1b\[[0-9;]*m/g, "");
const 今天紧凑 = () => new Date().toLocaleDateString("sv-SE").replace(/-/g, "");

function 临时目录(名 = "污染兜底-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), 名));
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

const 在线 = (待处理 = []) => ({
  检查时间: "2026/12/4 09:00:00",
  表: "在线表",
  读表通道: "金山 AirScript webhook（只读）",
  列表总数: 待处理.length,
  电商行数: 待处理.length,
  非电商行数: 0,
  待处理,
  全部未审核: 待处理,
  今天支付: [],
  已知例外: [],
  统计: { 抓到: 待处理.length, 待处理: 待处理.length, 漏处理: 待处理.length },
});

test("#898 离线判定：文件名/目录/读表通道/表/数据源 任一命中都算离线", () => {
  assert.ok(项详情.离线原因("未审核金山-20261204-100000-离线.json", "D:/x", {}));
  assert.ok(项详情.离线原因("x.json", "D:/离线目录", {}));
  assert.ok(项详情.离线原因("x.json", "D:/x", { 表: "离线测试数据" }));
  assert.ok(项详情.离线原因("x.json", "D:/x", { 读表通道: "离线数据（--数据）" }));
  assert.ok(项详情.离线原因("x.json", "D:/x", { 数据源: { 文档名: "离线测试" } }));
  assert.ok(项详情.离线原因("x.json", "D:/x", { 读表通道: "未读取在线源" }));
  assert.equal(项详情.离线原因("x.json", "D:/x", { 表: "在线表", 读表通道: "在线" }), "");
});

test("#898 离线文件更新时跳过它，挑回在线结果并注明跳过了哪份", () => {
  const 目录 = 临时目录();
  const 今 = 今天紧凑();
  fs.writeFileSync(path.join(目录, `未审核金山-${今}-090000.json`), JSON.stringify(在线([{ 单号: "ONLINE-1", 漏处理: true }])));
  fs.writeFileSync(
    path.join(目录, `未审核金山-${今}-100000.json`),
    JSON.stringify({ 检查时间: "2026/12/4 10:00:00", 表: "离线测试数据", 读表通道: "离线数据（--数据；未读取在线源）", 待处理: [], 全部未审核: [] }),
  );
  用目录(3, 目录, () => {
    const 数 = 项详情.取详情(3);
    assert.equal(数.文件, `未审核金山-${今}-090000.json`, "挑了离线文件");
    assert.equal(数.行们.length, 1);
    assert.equal(数.跳过们.length, 1, "没记录跳过的离线文件");
    assert.match(数.跳过们[0].文件, /100000/);
    assert.match(数.说明, /已跳过 1 份离线\/测试数据/);
  });
});

test("#898 今天只剩离线文件：直说「要重跑在线读表」，页面不出现任何 0 条", () => {
  const 目录 = 临时目录();
  const 今 = 今天紧凑();
  fs.writeFileSync(
    path.join(目录, `未审核金山-${今}-100000.json`),
    JSON.stringify({ 检查时间: "2026/12/4 10:00:00", 表: "离线测试数据", 读表通道: "离线数据（--数据）", 待处理: [], 全部未审核: [] }),
  );
  用目录(3, 目录, () => {
    const 数 = 项详情.取详情(3);
    assert.equal(数.只有离线, true);
    assert.equal(数.文件, "");
    assert.equal(数.行们.length, 0);
    assert.equal(数.计数文, "无在线结果");
    assert.match(数.说明, /本轮只有离线测试数据，真实数据要重跑在线读表/);
    const 页 = 造明细页({ 标题: 数.标题, 取数据: () => 数 });
    const 全 = 去色(页.render({ columns: 150, contentHeight: 40, 选中: 0 }).join("\n"));
    assert.match(全, /无在线结果/);
    assert.match(全, /本轮只有离线测试数据，真实数据要重跑在线读表/);
    assert.doesNotMatch(全, /0 条/, `只剩离线文件时不许显示 0 条：\n${全}`);
  });
});

test("#898 目录名带「离线」也整目录跳过（哪怕内容看起来像在线）", () => {
  const 根 = 临时目录();
  const 目录 = path.join(根, "离线测试数据");
  fs.mkdirSync(目录);
  const 今 = 今天紧凑();
  fs.writeFileSync(path.join(目录, `未审核金山-${今}-100000.json`), JSON.stringify(在线([{ 单号: "ONLINE-1" }])));
  const 原 = 项详情.来源表["3"].目录;
  项详情.来源表["3"].目录 = 目录;
  try {
    const 数 = 项详情.取详情(3);
    assert.equal(数.只有离线, true);
    assert.match(数.说明, /本轮只有离线测试数据/);
  } finally {
    项详情.来源表["3"].目录 = 原;
    fs.rmSync(根, { recursive: true, force: true });
  }
});

test("#898 数据源对象里写「离线」也跳过（不只认字符串字段）", () => {
  const 目录 = 临时目录();
  const 今 = 今天紧凑();
  fs.writeFileSync(
    path.join(目录, `改单表-${今}-100000.json`),
    JSON.stringify({ 检查时间: "2026/12/4 10:00:00", 表: "改单表", 读表通道: "在线", 数据源: { 文档名: "离线测试表" }, 待处理: [] }),
  );
  用目录(5, 目录, () => {
    const 数 = 项详情.取详情(5);
    assert.equal(数.只有离线, true);
    assert.match(数.说明, /本轮只有离线测试数据/);
  });
});
