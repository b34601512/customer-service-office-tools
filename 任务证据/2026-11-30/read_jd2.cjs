"use strict";
const path = require("path");
const base = "D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目";
const { openStoreBrowser, attachStoreBrowser, closeStoreBrowser } = require(path.join(base, "src/engine/browser"));

async function main() {
  const profileDir = "D:\\硅基公司\\共享\\登录态\\店铺\\京东\\jd2-DEDAKJ德达医疗专卖店\\profile";
  const debugPort = 9452;
  const targetUrl = "https://shop.jd.com/jdm/trade/after-sale/independent-after-sale/list";
  let session = await attachStoreBrowser({ profileDir, port: debugPort }).catch(() => null);
  let openedByMe = false;
  if (!session) {
    session = await openStoreBrowser({ profileDir, targetUrl, debugPort });
    openedByMe = true;
  }
  try {
    const page = session.context.pages().find((p) => p.url().includes("shop.jd.com")) || (await session.context.newPage());
    if (!page.url().includes("independent-after-sale/list")) {
      await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 45000 });
    }
    await page.waitForTimeout(5000);
    console.log("URL=" + page.url());

    // 点开「待处理」标签
    const clicked = await page.evaluate(() => {
      const els = Array.from(document.querySelectorAll("div,span,li,a,button"));
      const tab = els.find((el) => /^待处理\s*\d*/.test((el.innerText || "").replace(/\s+/g, " ").trim()) && el.offsetParent !== null && (el.innerText || "").length < 20);
      if (tab) { tab.click(); return (tab.innerText || "").trim(); }
      return "";
    });
    console.log("CLICKED_TAB=" + clicked);
    await page.waitForTimeout(4000);

    const text = await page.evaluate(() => document.body.innerText || "");
    const lines = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const startIdx = Math.max(0, lines.findIndex((l) => l.includes("服务单号") || l.includes("订单号")));
    console.log("LINES_COUNT=" + lines.length);
    console.log(lines.slice(startIdx, startIdx + 60).join("\n"));
  } finally {
    if (openedByMe && typeof closeStoreBrowser === "function") {
      await closeStoreBrowser(session).catch(() => {});
    } else if (openedByMe && session && session.browser) {
      await session.browser.close().catch(() => {});
    }
  }
}

main().catch((e) => {
  console.error("ERR:", e && e.stack || e);
  process.exit(1);
});
