const fs = require("node:fs");
for (const p of [
  "D:/桌面/木婉清/客服工作巡检/tests/单列表显示.test.js",
  "D:/桌面/木婉清/客服工作巡检/tests/离线污染.test.js",
]) {
  let t = fs.readFileSync(p, "utf8");
  const before = t.length;
  t = t.split("未审核-${今天紧凑()}").join("未审核金山-${今天紧凑()}");
  t = t.split("未审核-${今}").join("未审核金山-${今}");
  t = t.split("未审核-20261204-100000-离线.json").join("未审核金山-20261204-100000-离线.json");
  fs.writeFileSync(p, t, "utf8");
  console.log(p, before, "->", t.length, "remaining old:", (t.match(/未审核-\$/g) || []).length);
}
