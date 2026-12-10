// 只读验证：今日旧快照 全部未审核 8 行 -> 金山矩阵(无漏处理列) -> 分析矩阵
// 期望与旧快照原文对上：总数8 电商6 非电商2 漏处理2 今天支付4 已知例外0
const fs = require("node:fs");
const path = require("node:path");
process.env.XUNJIAN_RECORDS = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "932-复算-备注-"));
const 金山 = require("D:/桌面/木婉清/客服工作巡检/tui/金山ERP未审核.js");
const 旧 = JSON.parse(fs.readFileSync("D:/硅基公司/员工/03.巡检员·霍青桐/专项/ERP未审核检查/runtime/未审核-20261210-091726.json", "utf8"));
const 头 = ["单号", "平台", "店铺", "支付时间", "金额", "平台单号"];
const 矩阵 = [头, ...旧.全部未审核.map((r) => [r.单号, r.平台, r.店铺, r.支付时间, r.金额, r.平台单号])];
const 快照 = 金山.分析矩阵(矩阵, {
  读取时间: new Date(2026, 11, 10, 12, 0, 0),
  今天: new Date(2026, 11, 10, 12, 0, 0),
  已知例外表: 金山.读已知例外表(),
});
console.log("旧快照原文: 列表总数", 旧.列表总数, "电商", 旧.电商行数, "非电商", 旧.非电商行数, "待处理", 旧.待处理.length, "统计", JSON.stringify(旧.统计));
console.log("复算结果: 列表总数", 快照.列表总数, "电商", 快照.电商行数, "非电商", 快照.非电商行数, "待处理", 快照.待处理.length, "统计", JSON.stringify(快照.统计));
console.log("漏处理单号:", 快照.全部未审核.filter((r) => r.漏处理).map((r) => `${r.平台单号}(${r.原因})`).join(" | "));
console.log("今天支付", 快照.今天支付.length, "无支付时间", 快照.无支付时间.length, "已知例外", 快照.已知例外.length);
const 一致 = 快照.列表总数 === 8 && 快照.电商行数 === 6 && 快照.非电商行数 === 2 && 快照.统计.漏处理 === 2 && 快照.今天支付.length === 4 && 快照.已知例外.length === 0;
console.log(一致 ? "结论: 与旧快照原文逐项一致 ✓" : "结论: 不一致 ✗");
process.exitCode = 一致 ? 0 : 1;
