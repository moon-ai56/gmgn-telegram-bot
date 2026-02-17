import fetch from "node-fetch";
import { chromium } from "playwright";

const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;

const sent = new Set();

async function sendToTelegram(text) {
  const url = `https://api.telegram.org/bot${TELEGRAM_TOKEN}/sendMessage`;
  await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: TELEGRAM_CHAT_ID,
      text
    })
  });
}

function looksLikeSolAddress(s) {
  return typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  await page.goto("https://gmgn.ai/?chain=sol");

  await page.waitForTimeout(8000); // let page fully load

  setInterval(async () => {
    try {
      const links = await page.$$eval("a", els =>
        els.map(e => e.href)
      );

      for (const link of links) {
        if (link.includes("/sol/token/")) {
          const address = link.split("/sol/token/")[1].split("?")[0];

          if (looksLikeSolAddress(address) && !sent.has(address)) {
            sent.add(address);

            await sendToTelegram(
              `GMGN NEW\nCA: ${address}\nhttps://gmgn.ai/sol/token/${address}`
            );

            console.log("Sent:", address);
          }
        }
      }

    } catch (err) {
      console.log("Error:", err.message);
    }
  }, 5000); // every 5 seconds
}

run();
