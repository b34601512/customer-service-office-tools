// 只读勘查：pdd03 售后工作台「投诉预警 / 待商家处理」快速筛选条真实 DOM
// 不点任何按钮（连筛选也不点），只读 DOM + 截图。
const fs = require("fs");
const path = require("path");
const PROJ = "D:\\硅基公司\\员工\\06.电商店铺后台专员·骆冰\\专项\\22.后台售后服务单漏处理检查项目";
const { openStoreBrowser } = require(path.join(PROJ, "src/engine/browser.js"));
const OUT = __dirname;

const LIST_URL = "https://mms.pinduoduo.com/aftersales/aftersale_list";

async function main() {
  const session = await openStoreBrowser({
    profileDir: "D:\\硅基公司\\共享\\登录态\\店铺\\拼多多\\pdd03-DEDAKJ医疗器械官方旗舰店\\profile",
    targetUrl: LIST_URL,
    debugPort: 9446,
    keepOpen: false,
  });
  const page = session.page || session.context.pages()[0];
  await page.waitForTimeout(9000);
  console.log("URL:", page.url());
  const info = await page.evaluate(() => {
    const txt = (document.body.innerText || "");
    const desc = (el) => {
      const r = el.getBoundingClientRect();
      return {
        tag: el.tagName,
        cls: String(el.className || ""),
        text: (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80),
        w: Math.round(r.width), h: Math.round(r.height),
        x: Math.round(r.x), y: Math.round(r.y),
      };
    };
    // 1) 所有 class 里带 QuickFilter 的
    const quick = [...document.querySelectorAll('[class*="QuickFilter"]')].map(desc);
    // 2) 文本含「投诉预警」的所有元素（最小 5 个以内）
    const hits = [...document.querySelectorAll("body *")]
      .filter((e) => (e.textContent || "").includes("投诉预警") && e.children.length <= 2)
      .slice(0, 12).map(desc);
    // 3) 文本含「待商家处理」的元素
    const hits2 = [...document.querySelectorAll("body *")]
      .filter((e) => (e.textContent || "").includes("待商家处理") && e.children.length <= 2)
      .slice(0, 12).map(desc);
    // 4) 所有 class 含 filter 的容器（宽>200）
    const filterish = [...document.querySelectorAll('[class*="ilter"]')]
      .filter((e) => e.getBoundingClientRect().width > 150)
      .slice(0, 20).map(desc);
    return {
      url: location.href,
      title: document.title,
      loginPage: location.pathname.startsWith("/login"),
      bodyHead: txt.slice(0, 1200),
      quickFilterCount: quick.length,
      quick,
      complainHits: hits,
      waitSellerHits: hits2,
      filterish,
      totalRows: document.querySelectorAll('[class*="after-sales-table_order_item"]').length,
      has共有: (txt.match(/共有\s*\d+\s*条/) || [""])[0],
    };
  });
  fs.writeFileSync(path.join(OUT, "pdd03-dom-勘查.json"), JSON.stringify(info, null, 2), "utf8");
  await page.screenshot({ path: path.join(OUT, "pdd03-dom-勘查.png"), fullPage: false }).catch(() => {});
  console.log(JSON.stringify({ url: info.url, login: info.loginPage, quick: info.quickFilterCount, rows: info.totalRows, 共有: info.has共有 }, null, 2));
  console.log("bodyHead:", info.bodyHead.slice(0, 300).replace(/\n/g, " | "));
  await session.close();
  console.log("已关闭浏览器并放锁");
}
main().catch((e) => { console.error("失败:", e.message); process.exit(1); });
