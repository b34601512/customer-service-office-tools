// 只读读取 pdd03 售后工作台：「投诉预警」全部单 + 「待商家处理」全部单
// 只点快速筛选条与页码；绝不点同意退款/拒绝/申诉等业务按钮。
const fs = require("fs");
const path = require("path");
const PROJ = "D:\\硅基公司\\员工\\06.电商店铺后台专员·骆冰\\专项\\22.后台售后服务单漏处理检查项目";
const { openStoreBrowser } = require(path.join(PROJ, "src/engine/browser.js"));
const OUT = __dirname;
const LIST_URL = "https://mms.pinduoduo.com/aftersales/aftersale_list";

function 解析一单(行) {
  const 找值 = (标签) => {
    const i = 行.findIndex((l) => l.trim() === 标签);
    return i >= 0 && 行[i + 1] ? 行[i + 1].trim() : "";
  };
  const 全 = 行.join(" ");
  const 倒计时匹配 = 全.match(/（\s*([^（）]*?(?:未处理|自动退款)[^（）]*?)\s*）/);
  return {
    订单号: 找值("订单号：") || (全.match(/\b\d{6}-\d{12,}\b/) || [""])[0],
    申请时间: 找值("申请时间："),
    实收: (行.find((l) => l.startsWith("实收：")) || "").trim(),
    退款: (行.find((l) => l.startsWith("退款：")) || "").trim(),
    倒计时: 倒计时匹配 ? 倒计时匹配[1] : "",
    预警: 行.filter((l) => l.includes("投诉预警") || l.includes("预警")).join("；"),
    状态词: (全.match(/待消费者处理|待商家确认收货|待消费者寄货|退款成功|退款关闭|拼多多处理中|售后关闭|待商家处理|待商家举证|待买家处理/) || [""])[0],
    原文: 行,
  };
}

async function main() {
  const captures = [];
  const session = await openStoreBrowser({
    profileDir: "D:\\硅基公司\\共享\\登录态\\店铺\\拼多多\\pdd03-DEDAKJ医疗器械官方旗舰店\\profile",
    targetUrl: LIST_URL,
    debugPort: 9446,
    keepOpen: false,
  });
  const page = session.page || session.context.pages()[0];
  page.on("response", async (resp) => {
    try {
      const u = resp.url();
      if (!/afterSales|after-sales|aftersales/i.test(u)) return;
      const ct = String(resp.headers()["content-type"] || "");
      if (!/json/i.test(ct)) return;
      const body = await resp.text();
      if (!body || body.length > 4 * 1024 * 1024) return;
      const name = `${String(captures.length + 1).padStart(2, "0")}-${u.split("/").pop().split("?")[0]}.json`;
      fs.writeFileSync(path.join(OUT, name), body, "utf8");
      captures.push({ file: name, url: u, status: resp.status() });
    } catch { /* ignore */ }
  });
  await page.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
  await page.waitForTimeout(10000);

  const 读筛选条 = () => page.evaluate(() => {
    return [...document.querySelectorAll('[class*="MmsUiQuickFilter___content___"]')].map((e) => {
      const cls = String(e.className || "");
      const 文本 = (e.textContent || "").replace(/\s+/g, " ").trim();
      const m = 文本.match(/^(.*?)\s*(\d+)$/);
      const r = e.getBoundingClientRect();
      return {
        名: m ? m[1].trim() : 文本,
        数: m ? Number(m[2]) : null,
        已选中: /MmsUiQuickFilter___checked___/.test(cls),
        类名: cls,
        宽: Math.round(r.width),
        x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2),
      };
    });
  });
  const 读行 = () => page.$$eval('[class*="after-sales-table_order_item"]', (els) =>
    els.map((e) => e.innerText.split("\n").map((s) => s.trim()).filter(Boolean)));
  const 读总条数 = () => page.evaluate(() => {
    const m = (document.body.innerText || "").replace(/\s+/g, " ").match(/共有\s*(\d+)\s*条/);
    return m ? Number(m[1]) : null;
  });
  const 读计数 = () => page.evaluate(async () => {
    const r = await fetch("/mercury/mms/afterSales/queryCount", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    return { http: r.status, json: await r.json().catch(() => null) };
  });
  const 读预警条幅 = () => page.evaluate(() => {
    const m = (document.body.innerText || "").replace(/\s+/g, " ");
    const i = m.indexOf("因客服未及时帮消费者解决问题");
    return i >= 0 ? m.slice(Math.max(0, i - 10), i + 120) : "";
  });
  const 截 = (n) => page.screenshot({ path: path.join(OUT, `pdd03-${n}.png`) }).catch(() => {});

  async function 选筛选(名) {
    const 条们 = await 读筛选条();
    console.log(`  筛选条：${条们.map((c) => `${c.名}(${c.数})${c.已选中 ? "[已选]" : ""}`).join(" ")}`);
    const 目标 = 条们.find((c) => c.名 === 名);
    if (!目标) throw new Error(`没有「${名}」筛选条`);
    if (目标.已选中) { console.log(`  「${名}」已是选中态，跳过点击`); return 条们; }
    await page.mouse.click(目标.x, 目标.y);
    await page.waitForTimeout(3000);
    const 之后 = await 读筛选条();
    const 检 = 之后.find((c) => c.名 === 名);
    if (!检 || !检.已选中) throw new Error(`点「${名}」后回读未选中，停手：${之后.map((c) => c.名 + (c.已选中 ? "[已选]" : "")).join(" ")}`);
    console.log(`  ✓ 点击「${名}」并回读确认选中`);
    return 之后;
  }

  async function 读全部(标签) {
    const 总条数 = await 读总条数();
    let 行集 = await 读行();
    let 页 = 1;
    while (总条数 !== null && 行集.length < 总条数 && 页 < 10) {
      const before = new Set(行集.map((r) => 解析一单(r).订单号));
      const 点 = await page.evaluate((n) => {
        const 页码 = [...document.querySelectorAll('[class*="PGT_pagerItem"]')]
          .find((e) => e.children.length === 0 && (e.textContent || "").trim() === String(n) && e.getBoundingClientRect().width > 0);
        if (页码) { 页码.click(); return `页码${n}`; }
        const 箭头 = [...document.querySelectorAll('[class*="pagerNext"],[class*="PagerNext"],[class*="pager-next"]')]
          .find((e) => e.getBoundingClientRect().width > 0 && !/disabled/i.test(String(e.className)));
        if (箭头) { 箭头.click(); return "下一页"; }
        return null;
      }, 页 + 1);
      if (!点) break;
      await page.waitForTimeout(3000);
      const 本页 = await 读行();
      if (!本页.length || 本页.every((r) => before.has(解析一单(r).订单号))) { console.log(`  翻页失败：点了${点}没翻动`); break; }
      行集 = 行集.concat(本页);
      页 += 1;
    }
    console.log(`  [${标签}] 共有=${总条数}，读 ${页} 页 / ${行集.length} 行`);
    return { 总条数, 页数: 页, 单们: 行集.map(解析一单) };
  }

  const 计数 = await 读计数();
  console.log("queryCount:", JSON.stringify(计数.json && 计数.json.result));

  const 条们 = await 选筛选("投诉预警");
  await page.waitForTimeout(1500);
  const 预警条幅 = await 读预警条幅();
  const 投诉预警 = await 读全部("投诉预警");
  await 截("投诉预警");

  const 条们2 = await 选筛选("待商家处理");
  await page.waitForTimeout(2000);
  const 待商家处理 = await 读全部("待商家处理");
  await 截("待商家处理");

  const 结 = {
    checkedAt: new Date().toISOString(),
    url: page.url(),
    接口计数: 计数.json && 计数.json.result,
    筛选条: 条们.map(({ 名, 数, 已选中 }) => ({ 名, 数, 已选中 })),
    筛选条DOM: 条们.map(({ 名, 类名, 宽 }) => ({ 名, 类名, 宽 })),
    预警条幅,
    投诉预警,
    待商家处理,
    接口抓包: captures,
  };
  fs.writeFileSync(path.join(OUT, "pdd03-读取结果.json"), JSON.stringify(结, null, 2), "utf8");
  console.log("\n=== 投诉预警 明细 ===");
  for (const a of 投诉预警.单们) console.log(JSON.stringify(a, null, 1));
  console.log("\n=== 待商家处理 前几单 ===");
  for (const a of 待商家处理.单们.slice(0, 6)) console.log(`${a.订单号} | ${a.状态词} | ${a.倒计时} | ${a.实收} | ${a.退款}`);
  await session.close();
  console.log("已关闭浏览器并放锁");
}
main().catch((e) => { console.error("失败:", e.stack || e.message); process.exit(1); });
