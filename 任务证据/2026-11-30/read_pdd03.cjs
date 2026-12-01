"use strict";
const path = require("path");
const { chromium } = require("playwright-core");
const base = "D:/硅基公司/员工/06.电商店铺后台专员·骆冰/专项/22.后台售后服务单漏处理检查项目";
const { resolveStore } = require(path.join(base, "src/config/stores"));
const { openStoreBrowser, attachStoreBrowser, closeStoreBrowser } = require(path.join(base, "src/engine/browser"));

async function main() {
  const store = {
    profileDir: "D:\\硅基公司\\共享\\登录态\\店铺\\拼多多\\pdd03-DEDAKJ医疗器械官方旗舰店\\profile",
    debugPort: 9446,
  };
  let session = await attachStoreBrowser({ profileDir: store.profileDir, port: store.debugPort || 9446 }).catch(() => null);
  let openedByMe = false;
  if (!session) {
    session = await openStoreBrowser({
      profileDir: store.profileDir,
      targetUrl: "https://mms.pinduoduo.com/aftersales/aftersale_list",
      debugPort: store.debugPort || 9446,
    });
    openedByMe = true;
  }
  try {
    const page = session.context.pages().find((p) => p.url().includes("pinduoduo.com")) || (await session.context.newPage());
    if (!page.url().includes("aftersale_list")) {
      await page.goto("https://mms.pinduoduo.com/aftersales/aftersale_list", { waitUntil: "domcontentloaded", timeout: 45000 });
    }
    await page.waitForTimeout(5000);
    console.log("URL=" + page.url());

    // 探测页面快速筛选元素
    const domInfo = await page.evaluate(() => {
      const els = Array.from(document.querySelectorAll("div,span,button,label")).filter((el) => {
        const t = (el.innerText || "").trim();
        return /^(投诉预警|待商家处理|待商家举证)/.test(t) && t.length < 25;
      });
      return els.slice(0, 12).map((el) => ({
        tag: el.tagName,
        text: (el.innerText || "").replace(/\s+/g, " ").trim(),
        cls: el.className,
        parentCls: el.parentElement ? el.parentElement.className : "",
      }));
    });
    console.log("DOM_CHIPS=" + JSON.stringify(domInfo, null, 2));

    // 只读点击「投诉预警」
    const target = page.locator("text=/^投诉预警/").first();
    if (await target.isVisible().catch(() => false)) {
      await target.click({ timeout: 5000 });
      await page.waitForTimeout(3000);
    }

    const bodyText = await page.evaluate(() => document.body.innerText || "");
    const lines = bodyText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const idx = lines.findIndex((l) => l.startsWith("订单号：") || l.includes("投诉预警"));
    console.log("AFTER_CLICK_URL=" + page.url());
    // 输出包含订单号的行及上下文
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].startsWith("订单号：") || lines[i].includes("投诉预警")) {
        console.log(`--- MATCH@${i} ---`);
        console.log(lines.slice(Math.max(0, i - 2), Math.min(lines.length, i + 22)).join("\n"));
        if (i > 120) break;
      }
    }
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
