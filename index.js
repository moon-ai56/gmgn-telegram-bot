import fetch from "node-fetch";
import { chromium } from "playwright";

console.log("✅ GMGN bot starting...", new Date().toISOString());

const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;

if (!TELEGRAM_TOKEN || !TELEGRAM_CHAT_ID) {
  console.error("❌ Missing env vars. Set TELEGRAM_TOKEN and TELEGRAM_CHAT_ID in Railway Variables.");
  process.exit(1);
}

const GMGN_URL = "https://gmgn.ai/?chain=sol";
const sent = new Set();

async function sendToTelegram(text) {
  const url = `https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: TELEGRAM_CHAT_ID,
      text,
      disable_web_page_preview: true
    })
  });

  const j = await res.json().catch(() => ({}));
  if (!j.ok) console.error("❌ Telegram send error:", j);
}

function looksLikeSolAddress(s) {
  return typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
}

function extractCAFromHref(href) {
  const m = String(href).match(/\/(sol\/)?token\/([1-9A-HJ-NP-Za-km-z]{32,44})/);
  return m ? m[2] : null;
}

async function loop() {
  console.log("🌐 Launching browser...");
  const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });

  const page = await browser.newPage();
  await page.setViewportSize({ width: 1400, height: 900 });

  console.log("➡️ Opening GMGN:", GMGN_URL);
  await page.goto(GMGN_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForTimeout(8000);

  await sendToTelegram("✅ GMGN Railway bot is LIVE");

  while (true) {
    try {
      // Don’t full reload every tick (heavy). Just scan what’s rendered.
      const hrefs = await page.$$eval("a[href*='/token/']", as =>
        as.map(a => a.getAttribute("href") || "").filter(Boolean)
      );

      let found = 0;
      for (const href of hrefs) {
        const ca = extractCAFromHref(href);
        if (!ca || !looksLikeSolAddress(ca) || sent.has(ca)) continue;

        sent.add(ca);
        found++;

        await sendToTelegram(`GMGN NEW\nCA: ${ca}\nhttps://gmgn.ai/sol/token/${ca}`);
        console.log("📩 Sent:", ca);
      }

      console.log(`🔁 Tick ${new Date().toISOString()} | links=${hrefs.length} new=${found}`);

      // Keep memory bounded
      if (sent.size > 8000) {
        const arr = Array.from(sent).slice(-4000);
        sent.clear();
        arr.forEach(x => sent.add(x));
      }

      await page.waitForTimeout(2500);
    } catch (e) {
      console.error("⚠️ Tick error:", e?.message || e);

      // Try to recover the page if it crashed / navigated / blocked
      try {
        await page.goto(GMGN_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
        await page.waitForTimeout(8000);
      } catch (e2) {
        console.error("❌ Recovery failed:", e2?.message || e2);
        await page.waitForTimeout(5000);
      }
    }
  }
}

loop().catch(e => {
  console.error("💥 Fatal:", e?.message || e);
  process.exit(1);
});
